// What a guitarist sets up before playing, written over the first system.

import { pitchFromMidi, STANDARD_GUITAR_TUNING, type Part } from '@gakufu/core'
import { pitchName } from './accidentalSigns.ts'

// Open strings are named with flats: a guitar tuned down a half step is in
// E flat.
const FLAT_KEY = { fifths: -1, mode: 'major' } as const

// "Tuning: D A D G B E · Capo 2", from the lowest string up. Standard
// tuning goes unsaid.
export function setupText({ instrument, tuning, capo }: Part): string {
  if (instrument !== 'guitar') return ''
  const strings = tuning ?? STANDARD_GUITAR_TUNING
  const isStandard = strings.join() === STANDARD_GUITAR_TUNING.join()
  const names = strings.map((midi) => pitchName(pitchFromMidi(midi, FLAT_KEY)))
  return [
    ...(isStandard ? [] : [`Tuning: ${names.join(' ')}`]),
    ...(capo ? [`Capo ${capo}`] : []),
  ].join(' · ')
}
