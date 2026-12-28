// Note names and chord symbols with the sharp and flat signs they are
// printed with, for the "#" and "b" they are typed with.

import { ACCIDENTAL_TEXT, type Pitch } from '@gakufu/core'

function signs(typed: string): string {
  return typed.replaceAll('#', '♯').replaceAll('b', '♭')
}

// "B♭7♯9" from "Bb7#9": the signs after a note's letter, at the start or
// after a slash, and those before a number, as in "m7b5".
export function withAccidentalSigns(symbol: string): string {
  return symbol
    .replace(
      /(^|\/)([A-G])(##?|bb?)/g,
      (_, slash: string, letter: string, typed: string) =>
        slash + letter + signs(typed),
    )
    .replace(/(##?|bb?)(?=\d)/g, signs)
}

export function pitchName({
  step,
  alter,
}: Pick<Pitch, 'step' | 'alter'>): string {
  return withAccidentalSigns(step + ACCIDENTAL_TEXT[alter])
}
