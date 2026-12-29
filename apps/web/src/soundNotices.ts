// What is said when the sound the app asked for does not come.

import { inWords, type Told } from './pointer.ts'

export const NOT_TOUCHED: Told = {
  keys: 'No sound yet. Click the page, then Play.',
  touch: 'No sound yet. Tap the page, then Play.',
}
export const NOT_STARTED = 'The sound didn’t start. Press Play again.'
export const TAKEN = 'Another app may have the sound. End it, then Play.'
export const STOPPED = 'The sound stopped. Press Play to go on.'
// Said of an output that takes longer than most to start, while it is waited
// for.
export const SLOW = 'Waiting for the sound to start.'

// Whether a notice tells of a sound that failed, which has a “?” beside it.
export function isOfSound(notice: string): boolean {
  return [inWords(NOT_TOUCHED), NOT_STARTED, TAKEN, STOPPED].includes(notice)
}
