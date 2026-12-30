// What the files of other programs call a part's instrument.

import type { Part } from './model.ts'

// The name, MusicXML sound, and General MIDI program (counted from 1) of
// a part's instrument.
export function partSound(part: Part): {
  name: string
  sound: string
  program: number
} {
  if (part.instrument === 'piano') {
    return { name: 'Piano', sound: 'keyboard.piano', program: 1 }
  }
  if (part.instrument === 'guitar') {
    return { name: 'Guitar', sound: 'pluck.guitar', program: 25 }
  }
  return part.recorder?.size === 'alto'
    ? {
        name: 'Alto Recorder',
        sound: 'wind.flutes.recorder.alto',
        program: 75,
      }
    : {
        name: 'Soprano Recorder',
        sound: 'wind.flutes.recorder.soprano',
        program: 75,
      }
}
