// What the app says about a part's instrument, in the editor and in the
// library alike.

import { tabPositions, type Instrument, type Part } from '@gakufu/core'
import { recorderNote } from '@gakufu/theory'

export const INSTRUMENTS: Instrument[] = ['piano', 'recorder', 'guitar']

// Each instrument as a choice or a heading; inside a sentence it is lower
// case, which its own name is.
export const INSTRUMENT_NAMES: Record<Instrument, string> = {
  piano: 'Piano',
  recorder: 'Recorder',
  guitar: 'Guitar',
}

// How many notes of a recorder or guitar part its instrument cannot play.
export function countOutOfRange(part: Part): number {
  const notes = part.staves.flatMap((staff) =>
    staff.measures.flatMap((measure) =>
      measure.voices.flatMap((voice) => voice.events.map(({ notes }) => notes)),
    ),
  )
  const { recorder, tuning } = part
  if (recorder) {
    return notes
      .flat()
      .filter((note) => recorderNote(note, recorder).problem !== undefined)
      .length
  }
  if (!tuning) return 0
  return notes
    .flatMap((event) => tabPositions(event, tuning, part.capo))
    .filter((place) => place === undefined).length
}

// What to say after a part has changed instrument: nothing, or how many
// of its notes the new instrument cannot reach.
export function rangeNotice(part: Part): string | undefined {
  const count = countOutOfRange(part)
  if (count === 0) return undefined
  const notes = count === 1 ? '1 note is' : `${count} notes are`
  return `${notes} out of its range.`
}
