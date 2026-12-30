// What the app says about a part's instrument, in the editor and in the
// library alike.

import {
  tabPositions,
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

// How many notes of one chord a part's recorder or guitar cannot play: those
// past its ends, and those a guitar has no string left for.
export function chordOutOfRange(
  chord: Note[],
  { recorder, tuning, capo }: Part,
): number {
  if (recorder) {
    return chord.filter(
      (note) => recorderNote(note, recorder).problem !== undefined,
    ).length
  }
  if (!tuning) return 0
  return tabPositions(chord, tuning, capo).filter(
    (place) => place === undefined,
  ).length
}

// How many notes of a recorder or guitar part its instrument cannot play.
export function countOutOfRange(part: Part): number {
  return part.staves
    .flatMap(({ measures }) => measures.flatMap(({ voices }) => voices))
    .flatMap(({ events }) => events)
    .reduce((sum, { notes }) => sum + chordOutOfRange(notes, part), 0)
}

// What to say after a part has changed instrument: nothing, or how many
// of its notes the new instrument cannot reach.
export function rangeNotice(part: Part): string | undefined {
  const count = countOutOfRange(part)
  if (count === 0) return undefined
  const notes = count === 1 ? '1 note is' : `${count} notes are`
  return `${notes} out of its range.`
}
