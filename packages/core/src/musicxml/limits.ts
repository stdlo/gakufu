// How large a score an import takes. A damaged or made-up file can ask in a
// few characters for more notes, staves, or measures than memory holds, so
// each is held to a number that no real score reaches.

import { TICKS_PER_QUARTER } from '../ticks.ts'
import { MusicXmlError } from './xml.ts'

const MOST_PARTS = 500
const MOST_STAVES = 100
// 1,000 whole notes. Music written with no barlines at all stays far below.
const LONGEST_MEASURE = 4000 * TICKS_PER_QUARTER
// Every measure of every part. The longest works for a full orchestra come
// to somewhat over half of this.
const MOST_MEASURES = 200_000
// 2,000,000 whole notes, counting every note and move forward in time, and
// the measures of every part by their time signatures.
const LONGEST_SCORE = 8_000_000 * TICKS_PER_QUARTER

// Five octaves in semitones, past which a pitch has no place on a staff.
const FURTHEST_TRANSPOSITION = 60

export function checkStaffCount(staves: number): void {
  if (staves > MOST_STAVES) {
    throw new MusicXmlError(
      `A part of the MusicXML file has ${staves} staves, more than any real ` +
        'score has. The file may be damaged',
    )
  }
}

export function checkMeasureCount(parts: number, measures: number): void {
  if (parts > MOST_PARTS || parts * measures > MOST_MEASURES) {
    throw new MusicXmlError(
      `The score is too large to import: ${parts} parts of ${measures} ` +
        'measures',
    )
  }
}

export function checkMeasureLength(ticks: number, index: number): void {
  if (ticks > LONGEST_MEASURE) {
    throw new MusicXmlError(
      `Measure ${index + 1} of the MusicXML file is longer than any real ` +
        'measure. The file may be damaged',
    )
  }
}

export function checkTransposition(semitones: number): void {
  if (Math.abs(semitones) > FURTHEST_TRANSPOSITION) {
    throw new MusicXmlError(
      `A part of the MusicXML file sounds ${Math.abs(semitones)} semitones ` +
        'from where it is written, further than any real part. The file may ' +
        'be damaged',
    )
  }
}

// Adds up what is read, so that many long measures are refused as one
// endless one is.
export class ScoreLength {
  #ticks = 0

  add(ticks: number): void {
    this.#ticks += ticks
    if (this.#ticks > LONGEST_SCORE) {
      throw new MusicXmlError('The score is too long to import')
    }
  }
}
