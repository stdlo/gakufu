// What the values of a file are held to: the checks every part of a score
// is read with, and the limits, which are far past any real score and keep a
// file from asking the editor to draw or play something that would hang it.

import { HIGHEST_OCTAVE, LOWEST_OCTAVE } from './model.ts'
import { STEPS } from './pitch.ts'
import { TICKS_PER_QUARTER } from './ticks.ts'

export type Json = Record<string, unknown>

export function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function isOneOf<T extends string | number>(
  value: unknown,
  choices: readonly T[],
): value is T {
  return choices.some((choice) => choice === value)
}

export function isOptional(
  value: unknown,
  type: 'string' | 'number' | 'boolean',
) {
  return value === undefined || typeof value === type
}

// A whole number within limits.
export function isWithin(
  value: unknown,
  least: number,
  most: number,
): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= least &&
    value <= most
  )
}

// How many verses a note can have words of.
export const MOST_VERSES = 20

export const MOST = {
  measures: 10_000,
  // An imported orchestral score or a MIDI file of many tracks has more
  // parts than anyone writes here, and must still save and open.
  parts: 64,
  staves: 2,
  voices: 2,
  events: 256,
  notes: 12,
  // Of the whole score. A piano piece of 333 measures has 4,069.
  eventsInScore: 200_000,
  strings: 12,
  fret: 36,
  capo: 24,
  verse: MOST_VERSES,
  ending: 99,
  beats: 64,
  tupletNotes: 64,
  // The ticks of the longest measure, 64 whole notes.
  measureTicks: 64 * 4 * TICKS_PER_QUARTER,
  // A measure has few issues: its length, its range, a jump.
  passed: 8,
}

// The longest texts, in characters. A lyric can be a whole line of a chord
// sheet. Tempo words have a limit of their own.
export const LONGEST_TEXT = {
  title: 1000,
  composer: 1000,
  scoreText: 5000,
  lyric: 1000,
  chordSymbol: 200,
  words: 200,
  rehearsal: 20,
  finding: 200,
  // A soundfont's own name, and one of its sounds'.
  soundName: 256,
}

export function isText(value: unknown, longest: number): value is string {
  return typeof value === 'string' && value.length <= longest
}

// Text that is written on one line and says something.
export function isLine(value: unknown, longest: number): value is string {
  return isText(value, longest) && value.trim() === value && /^.+$/.test(value)
}

// A title or a name on one line and in its own order: with no control
// characters, and none of those that turn the direction of the text round
// them, by which it could be shown as another than it is.
export function plainLine(text: string): string {
  return text
    .replaceAll(/\p{Cc}+/gu, ' ')
    .replaceAll(/[\u202a-\u202e\u2066-\u2069]/g, '')
}

export function isAlter(value: unknown): boolean {
  return isOneOf(value, [-2, -1, 0, 1, 2])
}

// A pitch in an octave a note can be written in.
export function isPitch(value: unknown): value is Json {
  return (
    isObject(value) &&
    isOneOf(value.step, STEPS) &&
    isAlter(value.alter) &&
    isWithin(value.octave, LOWEST_OCTAVE, HIGHEST_OCTAVE)
  )
}
