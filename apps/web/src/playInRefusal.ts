// Why playing in could not start, or has ended, and what is said during
// a take, in plain words.

import { SoundOff } from '@gakufu/playback'
import { NOT_STARTED } from './playback.ts'

// What anything that would change the score is told during a take,
export const TAKING = 'Playing in: press Stop, or Esc, to end the take.'
// and while a recorded one is written down, when the panel may be closed.
export const WRITING_DOWN =
  'Writing down what was recorded: press Cancel in “Play in” to drop it.'

// Playing in that can't go on, with a message for the owner.
export class PlayInRefused extends Error {}

export const NO_MIDI =
  'This browser has no Web MIDI, so it can’t hear a MIDI instrument. ' +
  'Chrome and Edge have it, and Firefox on a computer; Safari doesn’t. ' +
  'The microphone works here.'
export const NO_INSTRUMENT = 'No MIDI instrument is connected.'
export const ANOTHER_INSTRUMENT =
  'The MIDI instrument you chose is no longer connected, but another is. ' +
  'Choose where the notes come from, then press Start again.'
export const INSTRUMENT_GONE =
  'The MIDI instrument was disconnected, which ended playing in. What you ' +
  'played is kept.'
export const IN_USE =
  'The MIDI instrument can’t be opened: another program may be using it. ' +
  'Close that program, then press Start again.'
export const NO_MICROPHONE = 'This browser can’t open a microphone.'
export const MICROPHONE_GONE =
  'The microphone was disconnected, which ended playing in. What you ' +
  'played is kept.'
export const NOT_HEARD =
  'The microphone didn’t hear the clicks, as with headphones on, so the ' +
  'notes are timed by how late the browser says its own sound is.'

export const NOTHING_HEARD =
  'No notes were heard in the recording, so nothing was written.'
export const RECORDED_LONG_ENOUGH =
  'A recording ends after five minutes. What was played until then is ' +
  'written.'

export function notHeard(names: string[]): string {
  return (
    `Not heard, as another program may be using it: ${names.join(', ')}. ` +
    'Every other instrument is.'
  )
}

const NOT_ALLOWED =
  'The browser didn’t allow it. Allow it for this site in the browser’s ' +
  'settings, then press Start again.'

// What each of the browser's own refusals means.
const REASONS: Record<string, string> = {
  NotFoundError: 'No microphone was found.',
  NotAllowedError: NOT_ALLOWED,
  SecurityError: NOT_ALLOWED,
  NotReadableError:
    'The microphone can’t be opened: another program may be using it. ' +
    'Close that program, then press Start again.',
}

const OTHER_REASON =
  'The browser couldn’t open it. Reload the page, then press Start again.'

// The message for an error that stopped playing in from starting. One that
// is neither ours nor the browser's refusal is a fault, and is thrown on.
export function reasonFor(error: unknown): string {
  if (error instanceof PlayInRefused) return error.message
  if (error instanceof SoundOff) return NOT_STARTED
  if (error instanceof DOMException) return REASONS[error.name] ?? OTHER_REASON
  throw error
}
