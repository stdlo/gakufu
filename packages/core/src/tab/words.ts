// What the lines around a tab say: its title, capo, time signature, and
// sections, the chord names over it, and letters for its rhythm.

import type { TimeSignature } from '../model.ts'
import { TICKS_PER_QUARTER } from '../ticks.ts'

// Something written over a system, at a column of the text.
export type Above<T> = { column: number; value: T }

export type IsChordName = (name: string) => boolean

function tokensOf(line: string): Above<string>[] {
  return [...line.matchAll(/\S+/g)].map(({ 0: value, index }) => ({
    column: index,
    value,
  }))
}

// What stands between chord names without being one.
const BETWEEN_CHORDS = /^([|%-]+|N\.?C\.?|\(?x\d+\)?)$/i

// The chord names of a line that has nothing else, or undefined for a line of
// words. "A" and "Am" are words too, so every other word must look like a
// chord, and at least half of them must be one that is known.
export function chordsIn(
  line: string,
  isChordName: IsChordName,
): { chords: Above<string>[]; unknown: number } | undefined {
  const tokens = tokensOf(line).filter(
    ({ value }) => !BETWEEN_CHORDS.test(value),
  )
  const chords = tokens.filter(({ value }) => isChordName(value))
  const isLine =
    chords.length > 0 &&
    chords.length * 2 >= tokens.length &&
    tokens.every(({ value }) => /^[A-G]\S{0,11}$/.test(value))
  return isLine ? { chords, unknown: tokens.length - chords.length } : undefined
}

const LETTER_TICKS: Record<string, number> = {
  w: TICKS_PER_QUARTER * 4,
  h: TICKS_PER_QUARTER * 2,
  q: TICKS_PER_QUARTER,
  e: TICKS_PER_QUARTER / 2,
  s: TICKS_PER_QUARTER / 4,
  t: TICKS_PER_QUARTER / 8,
}

// The note lengths of a line such as "Q  E. S H", in ticks: a letter for a
// whole, half, quarter, eighth, sixteenth, or thirty-second note, and a dot.
export function lengthsIn(line: string): Above<number>[] | undefined {
  const tokens = tokensOf(line)
  // One letter alone is as likely the chord E.
  if (tokens.length < 2) return undefined
  const lengths = tokens.flatMap(({ column, value }) => {
    const [, letter = '', dot] = /^([whqest])(\.)?$/i.exec(value) ?? []
    const ticks = LETTER_TICKS[letter.toLowerCase()]
    return ticks ? [{ column, value: dot ? ticks * 1.5 : ticks }] : []
  })
  return lengths.length === tokens.length ? lengths : undefined
}

const HIGHEST_CAPO = 12

export function capoIn(line: string): number | undefined {
  const [, fret] =
    /\bcapo\b\D{0,20}(\d{1,2})(?!\d)/i.exec(line) ??
    /\b(\d{1,2})(?:st|nd|rd|th) fret capo\b/i.exec(line) ??
    []
  const capo = Number(fret)
  return capo >= 1 && capo <= HIGHEST_CAPO ? capo : undefined
}

const TIME = String.raw`(\d{1,2})\/(2|4|8|16)(?![\d/])`
const TIMES = [
  new RegExp(String.raw`^\s*\(?${TIME}\)?\s*$`),
  new RegExp(String.raw`\b(?:time|meter|signature|in)\b\W{0,3}${TIME}`, 'i'),
  new RegExp(String.raw`(?<![\d/])${TIME} (?:time|meter)\b`, 'i'),
]

export function timeIn(line: string): TimeSignature | undefined {
  for (const pattern of TIMES) {
    const [, beats, beatType] = pattern.exec(line) ?? []
    const time = { beats: Number(beats), beatType: Number(beatType) }
    if (time.beats >= 1 && time.beats <= 16) return time
  }
  return undefined
}

const SECTION_KIND = String.raw`(?:(?:repeat|first|last|final|main|guitar|pre|post)[ -]?)?(?:intro|verse|chorus|bridge|solo|outro|interlude|instrumental|refrain|riff|break|tag|hook|coda|ending|end)`
const SECTION_NUMBER = String.raw`(?: ?\d+| (?:[ivx]+|one|two|three|four|five|six))`
// A section's name on a line of its own, as "Verse 1", "Pre-Chorus:",
// "(Chorus)", "VERSE II", or "Repeat Chorus (softly)".
const SECTION = new RegExp(
  String.raw`^\s*\(?(${SECTION_KIND}${SECTION_NUMBER}?)\)?\s*(?:\([^()]*\))?\s*:?\s*$`,
  'i',
)

export function sectionIn(line: string): string | undefined {
  const [, name] =
    /^\s*\[([^\][]{1,40})\]/.exec(line) ?? SECTION.exec(line) ?? []
  return name?.trim()
}

const NO_TITLE =
  /^(artist|album|author|by|key|tempo|difficulty|legend|chords|strumming|note)\s*:|^(tabbed|transcribed|arranged) by\b|https?:|www\.|--|^\W*$/i
const LONGEST_TITLE = 80

// The title a line gives: "Greensleeves", "Song - Artist", or "Title: Song".
export function titleIn(line: string): string | undefined {
  const text = line.replace(/^\s*(title|song)\s*:/i, '').trim()
  const isSentence = /[.!?:,]$/.test(text) && text.split(/\s+/).length > 5
  return NO_TITLE.test(text) || text.length > LONGEST_TITLE || isSentence
    ? undefined
    : text
}
