import { pitchFromMidi } from '@gakufu/core/chordText'

export type NoteName = { letter: string; octave: number }

const WITH_SHARPS = { fifths: 0, mode: 'major' } as const
const WITH_FLATS = { fifths: -3, mode: 'major' } as const

// What a MIDI note is called, with a sharp, or a flat where a tuning is
// written with flats.
export function nameOf(note: number, hasFlats = false): NoteName {
  const key = hasFlats ? WITH_FLATS : WITH_SHARPS
  const { step, alter, octave } = pitchFromMidi(note, key)
  const sign = alter === 0 ? '' : alter < 0 ? '♭' : '♯'
  return { letter: step + sign, octave }
}
