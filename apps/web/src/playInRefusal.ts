// Why playing in could not start, or has ended, and what is said during
// a take, in plain words.

import { SoundOff } from '@gakufu/playback'
import type { Told } from './pointer.ts'

// What anything that would change the score is told during a take,
export const TAKING: Told = {
  keys: 'Playing in. Stop or Esc ends the take.',
  touch: 'Playing in. “Stop” ends the take.',
}
// and while a recorded one is written down, when the panel may be closed.
export const WRITING_DOWN =
  'Writing the take down. Cancel in “Play in” drops it.'

// Playing in that can't go on, with a message for the user.
export class PlayInRefused extends Error {}

export const NO_MIDI =
  'No Web MIDI here. Use Chrome or Edge, or the microphone.'
export const NO_INSTRUMENT = 'No MIDI instrument is connected.'
export const ANOTHER_INSTRUMENT =
  'That MIDI instrument is gone. Choose another, then Start.'
export const INSTRUMENT_GONE =
  'MIDI instrument disconnected. What you played is kept.'
export const IN_USE = 'MIDI instrument busy. Close what uses it, then Start.'
export const NO_MICROPHONE = 'This browser can’t open a microphone.'
export const MICROPHONE_GONE =
  'Microphone disconnected. What you played is kept.'
export const SOUND_STOPPED = 'The sound stopped. What you played is kept.'
export const NOT_HEARD =
  'Clicks not heard, so the timing is the browser’s guess.'

export const NOTHING_HEARD = 'No notes heard. Nothing written.'
export const RECORDED_LONG_ENOUGH =
  'Five minutes is the limit. That much is written.'

export function notHeard(names: string[]): string {
  return `Not heard, maybe in use elsewhere: ${names.join(', ')}.`
}

const NOT_ALLOWED = 'The browser didn’t allow it. Allow it in its settings.'

// What each of the browser's own refusals means.
const REASONS: Record<string, string> = {
  NotFoundError: 'No microphone was found.',
  NotAllowedError: NOT_ALLOWED,
  SecurityError: NOT_ALLOWED,
  NotReadableError: 'Microphone busy. Close what uses it, then Start.',
}

const NOT_STARTED = 'The sound didn’t start. Press Start again.'
const OTHER_REASON = 'The browser couldn’t open it. Reload, then Start.'

// The message for an error that stopped playing in from starting. One that
// is neither ours nor the browser's refusal is a fault, and is thrown on.
export function reasonFor(error: unknown): string {
  if (error instanceof PlayInRefused) return error.message
  if (error instanceof SoundOff) return NOT_STARTED
  if (error instanceof DOMException) return REASONS[error.name] ?? OTHER_REASON
  throw error
}
