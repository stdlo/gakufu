// What the tuner says of a pitch: which note it is tuned to, and how far off.

import { centsFrom, nearestNote, stringPlayed, type Shown } from '@gakufu/tools'

// Within this many cents of a note a string is in tune, and it stays so until
// it is a little further off, so that the word does not flicker.
const IN_TUNE_CENTS = 3
const STILL_IN_TUNE_CENTS = 4

// What is tuned: the strings of a guitar, with the one that was picked by hand
// if one was, or any note.
export type TunedTo = {
  a: number
  strings: readonly number[] | undefined
  picked: number | undefined
}

export type Reading = {
  // The MIDI note, and the string it is of, by its place from the lowest.
  note: number
  string: number | undefined
  cents: number
  isInTune: boolean
  isSounding: boolean
}

export function readingOf(
  { hertz, isSounding }: Shown,
  { a, strings, picked }: TunedTo,
  before: Reading | undefined,
): Reading {
  const string =
    picked ?? (strings && stringPlayed(strings, hertz, a, before?.string))
  const note = strings?.[string ?? 0] ?? nearestNote(hertz, a)
  const cents = centsFrom(note, hertz, a)
  const wasInTune = before?.isInTune === true && before.note === note
  const isInTune =
    Math.abs(cents) <= (wasInTune ? STILL_IN_TUNE_CENTS : IN_TUNE_CENTS)
  return { note, string, cents, isInTune, isSounding }
}

// The cents as they are shown, with a true minus.
export function centsText(cents: number): string {
  const whole = Math.round(Math.abs(cents))
  const sign = whole === 0 ? '' : cents < 0 ? '−' : '+'
  return `${sign}${whole} ${whole === 1 ? 'cent' : 'cents'}`
}
