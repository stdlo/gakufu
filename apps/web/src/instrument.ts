// What the app says about a part's instrument, in the editor and in the
// library alike.

import type { Instrument, InstrumentRefusal } from '@gakufu/core'

export const INSTRUMENTS: Instrument[] = ['piano', 'recorder', 'guitar']

// Why a part was not given another instrument, and what to do about it.
export const INSTRUMENT_REFUSALS: Record<InstrumentRefusal, string> = {
  'lower staff has notes':
    'The lower staff has notes, and a recorder or guitar part has one ' +
    'staff. Move or delete them first.',
  'clef changes':
    'This part changes clef along the way. Give it one clef first.',
}
