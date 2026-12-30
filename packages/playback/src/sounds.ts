// Which sounds are made here and which are played from recordings.

import type { ImportedSound, Instrument, Sound } from '@gakufu/core'

// A sound played from recordings of the instrument, which are fetched
// before it can be heard.
export type SampledSound = Exclude<Sound, Instrument>

// The sound made here that each sampled sound is nearest to. A part plays
// in it until the recordings have come, and where they can't be fetched.
export const OWN_SOUND: Record<SampledSound, Instrument> = {
  'grand-piano': 'piano',
  'nylon-guitar': 'guitar',
  'steel-guitar': 'guitar',
  'baroque-recorder': 'recorder',
  flute: 'recorder',
}

export function isImported(
  sound: Sound | ImportedSound,
): sound is ImportedSound {
  return typeof sound === 'object'
}

export function isSampled(sound: Sound): sound is SampledSound {
  return sound in OWN_SOUND
}
