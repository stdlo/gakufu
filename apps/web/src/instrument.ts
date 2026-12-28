// What the app says about a part's instrument, in the editor and in the
// library alike.

import {
  tabPositions,
  type Instrument,
  type InstrumentRefusal,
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

// Why a part was not given another instrument, and what to do about it.
export const INSTRUMENT_REFUSALS: Record<InstrumentRefusal, string> = {
  'lower staff is in use':
    'The lower staff has notes or markings, and a recorder or guitar part ' +
    'has one staff. Move or delete them first.',
  'clef changes':
    'This part changes clef along the way. Give it one clef first.',
  'bass clef':
    'This part is in the bass clef, which recorder and guitar music is ' +
    'not written in. Give it a treble clef first.',
  'out of range':
    'Some of its notes would land lower or higher than music is written.',
}

// How many notes of a recorder or guitar part its instrument cannot play.
function unplayable(part: Part): number {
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
  const count = unplayable(part)
  if (count === 0) return undefined
  const notes = count === 1 ? '1 note is' : `${count} notes are`
  return `Now a ${part.instrument} part. ${notes} out of its range.`
}
