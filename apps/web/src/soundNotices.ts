// What is said when the sound the app asked for does not come.

import { SoundOff } from '@gakufu/playback'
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

// Whether a notice tells of a sound that failed, which Help has more on.
export function isOfSound(notice: string): boolean {
  return [inWords(NOT_TOUCHED), NOT_STARTED, TAKEN, STOPPED].includes(notice)
}

// Why the sound did not come. An error that is not the browser's refusal is
// a fault of ours, and is thrown on.
export function whyNoSound(error: unknown): Told | string {
  if (error instanceof SoundOff && error.isInterrupted) return TAKEN
  const isSilence = error instanceof SoundOff || error instanceof DOMException
  if (!isSilence) throw error
  const isForbidden =
    !navigator.userActivation.hasBeenActive || error.name === 'NotAllowedError'
  return isForbidden ? NOT_TOUCHED : NOT_STARTED
}
