// What has been tuned: the browser keeps it until it is put back, and "Keep
// this" writes it to a file.

import type { LookName } from '../src/looks.ts'
import type { Ground } from './controls.ts'

export type Choice = {
  look: LookName
  // A colour is for the ground it was chosen on. Anything else is for both,
  // as it is in the stylesheets.
  on: Ground | 'light and dark'
  name: string
  property: string
  // What the stylesheets give the variable, and what was chosen over it.
  was: string
  now: string
  // The accent and the paper that were on in Options when a colour was
  // chosen, since either may give it another value.
  accent?: string | undefined
  paper?: string | undefined
}

const KEY = 'gakufu.tuned'

export function loadChoices(): Choice[] {
  return JSON.parse(localStorage.getItem(KEY) ?? '[]')
}

export function saveChoices(choices: Choice[]): void {
  localStorage.setItem(KEY, JSON.stringify(choices))
}
