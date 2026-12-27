// A part of a MuseScore file with what is true of it over a stretch of
// music, gathered before its measures are written.

import {
  child,
  childNumber,
  childrenNamed,
  childText,
  type XmlElement,
} from '../musicxml/xml.ts'
import {
  isBefore,
  spansOf,
  timeStaff,
  type Point,
  type Span,
  type TimedMeasure,
} from './timeline.ts'

export type PartStaff = {
  // Its place in the part, from 1.
  number: number
  isTablature: boolean
  // The clef it starts with when none is written.
  clef: string
  measures: TimedMeasure[]
  octaveLines: Span[]
}

export type MuseScorePart = {
  name: string
  instrument: XmlElement
  staves: PartStaff[]
  isDrums: boolean
  // The score is shown at sounding pitch, with nothing transposed.
  isConcertPitch: boolean
  endings: Span[]
  // The instruments played one after another, and from where.
  instruments: { from: Point; instrument: XmlElement }[]
}

export type Transposition = { diatonic: number; chromatic: number }

// `staves` are the elements that hold the part's music.
export function readPart(
  part: XmlElement,
  staves: XmlElement[],
  isConcertPitch: boolean,
): MuseScorePart | undefined {
  const instrument = child(part, 'Instrument')
  if (!instrument) return undefined
  const descriptions = childrenNamed(part, 'Staff')
  const read = staves.map((staff, index): PartStaff => {
    const description = descriptions[index]
    const type = child(description, 'StaffType')
    const measures = timeStaff(staff)
    return {
      number: index + 1,
      isTablature: type?.attributes['group'] === 'tablature',
      clef:
        childText(description, 'defaultTransposingClef') ??
        childText(description, 'defaultClef') ??
        'G',
      measures,
      octaveLines: spansOf(measures, 'Ottava'),
    }
  })
  return {
    name:
      childText(part, 'trackName') ?? childText(instrument, 'trackName') ?? '',
    instrument,
    staves: read,
    isConcertPitch,
    isDrums: childText(instrument, 'useDrumset') === '1',
    endings: read.flatMap(({ measures }) => spansOf(measures, 'Volta')),
    instruments: [
      { from: { measure: 0, tick: 0 }, instrument },
      ...(read[0]?.measures ?? []).flatMap(laterInstruments),
    ],
  }
}

function laterInstruments(
  { voices }: TimedMeasure,
  measure: number,
): MuseScorePart['instruments'] {
  return voices.flat().flatMap(({ element, tick }) => {
    const instrument =
      element.name === 'InstrumentChange'
        ? child(element, 'Instrument')
        : undefined
    return instrument ? [{ from: { measure, tick }, instrument }] : []
  })
}

// How far the notes sound from where they are written when the part starts,
// which is how all of the part is written in MusicXML.
export function startingTransposition(part: MuseScorePart): Transposition {
  return readTransposition(part.instrument)
}

// How many fifths a note's written spelling at this point is from the one it
// has when written as the part starts: 0 until an instrument with another
// transposition takes over.
export function fifthsFromStart(part: MuseScorePart, point: Point): number {
  const current = part.instruments.findLast(
    ({ from }) => !isBefore(point, from),
  )
  return current
    ? fifthsUp(readTransposition(current.instrument)) -
        fifthsUp(startingTransposition(part))
    : 0
}

// The same for a chord symbol, which a score shown at sounding pitch gives
// as it sounds.
export function chordShift(part: MuseScorePart, point: Point): number {
  return part.isConcertPitch
    ? -fifthsUp(startingTransposition(part))
    : fifthsFromStart(part, point)
}

// The sharps of a key signature as it is written when the part starts, or
// the flats as a number below 0. MuseScore 3 gives it as it is shown, and
// MuseScore 4 as it sounds and, where that differs, as it is shown.
export function writtenFifths(
  part: MuseScorePart,
  // Undefined for the key before any is given, which is shown without
  // sharps or flats.
  keySig: XmlElement | undefined,
  point: Point,
): number | undefined {
  const shown = childNumber(keySig, 'actualKey')
  const sounding = childNumber(keySig, 'concertKey')
  if (shown === undefined && sounding !== undefined) {
    return sounding - fifthsUp(startingTransposition(part))
  }
  const either = keySig ? (shown ?? childNumber(keySig, 'accidental')) : 0
  return either === undefined ? undefined : either + chordShift(part, point)
}

function readTransposition(instrument: XmlElement): Transposition {
  return {
    diatonic: childNumber(instrument, 'transposeDiatonic') ?? 0,
    chromatic: childNumber(instrument, 'transposeChromatic') ?? 0,
  }
}

// A transposition as a distance along the circle of fifths.
function fifthsUp({ diatonic, chromatic }: Transposition): number {
  return chromatic * 7 - diatonic * 12
}

// How far a note under an octave line sounds from what the file gives, in
// semitones.
export function octaveLineShift(staff: PartStaff, point: Point): number {
  const line = staff.octaveLines.find(
    ({ from, to }) => !isBefore(point, from) && isBefore(point, to),
  )
  const [, size, direction] =
    /^(8|15|22)(?:v|m)(a|b)/.exec(childText(line?.element, 'subtype') ?? '') ??
    []
  if (!size) return 0
  return Math.round(Number(size) / 7.5) * (direction === 'b' ? -12 : 12)
}
