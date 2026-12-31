// What the app says about a part's instrument, in the editor and in the
// library alike.

import {
  chordsByTick,
  placesTogether,
  type Instrument,
  type Note,
  type Part,
} from '@gakufu/core'
import { recorderNote } from '@gakufu/theory'

export const INSTRUMENTS: Instrument[] = ['piano', 'recorder', 'guitar']

// Each instrument as a choice or a heading; inside a sentence it is lower
// case, which its own name is.
export const INSTRUMENT_NAMES: Record<Instrument, string> = {
  piano: 'Piano',
  recorder: 'Recorder',
  guitar: 'Guitar',
}

// What a part is called inside a sentence: its instrument, and which one where
// the score has several, counted from the top.
export function partInWords(parts: Part[], index: number): string {
  const isAlike = ({ instrument }: Part) =>
    instrument === parts[index]?.instrument
  const name = parts[index]?.instrument ?? ''
  if (parts.filter(isAlike).length < 2) return name
  return `${name} ${parts.slice(0, index + 1).filter(isAlike).length}`
}

// How many notes struck together, by voice, a part's recorder or guitar cannot
// play: those past its ends, and those a guitar has no string left for.
export function struckOutOfRange(
  chords: Note[][],
  { recorder, tuning, capo = 0 }: Part,
): number {
  if (recorder) {
    return chords
      .flat()
      .filter((note) => recorderNote(note, recorder).problem !== undefined)
      .length
  }
  if (!tuning) return 0
  return placesTogether(chords, { tuning, capo })
    .flat()
    .filter((place) => place === undefined).length
}

// How many notes of a recorder or guitar part its instrument cannot play.
export function countOutOfRange(part: Part): number {
  return part.staves
    .flatMap(({ measures }) => measures)
    .flatMap((measure) => [...chordsByTick(measure).values()])
    .reduce((sum, chords) => sum + struckOutOfRange(chords, part), 0)
}

// What to say after a part has changed instrument: nothing, or how many
// of its notes the new instrument cannot reach.
export function rangeNotice(part: Part): string | undefined {
  const count = countOutOfRange(part)
  if (count === 0) return undefined
  const notes = count === 1 ? '1 note is' : `${count} notes are`
  return `${notes} out of its range.`
}
