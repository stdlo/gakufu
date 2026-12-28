// What the lines around a tab say: its title, capo, time signature, and
// sections, the chord names over it, and letters for its rhythm.

import type { TimeSignature } from '../model.ts'
import { TICKS_PER_QUARTER } from '../ticks.ts'

// Something written over a system, at a column of the text.
export type Above<T> = { column: number; value: T }

export type IsChordName = (name: string) => boolean

// A text with spaces for what a pattern finds, so that the rest keeps its
// columns, and how many times it was found. `isMeant` may pass over some.
export function blanked(
  text: string,
  pattern: RegExp,
  isMeant: (found: string) => boolean = () => true,
): { text: string; count: number } {
  let count = 0
  const without = text.replaceAll(pattern, (found) => {
    if (!isMeant(found)) return found
    count += 1
    return ' '.repeat(found.length)
  })
  return { text: without, count }
}

function tokensOf(line: string): Above<string>[] {
  return [...line.matchAll(/\S+/g)].map(({ 0: value, index }) => ({
    column: index,
    value,
  }))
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

// What a line tells of when it starts with its name and a colon, as
// "Tuning: E A D G B E" and "Chords used:" do. Such a line is never sung or
// played.
const FACT =
  /^\s*(?:(?:standard |guitar )?tuning|tuned(?: to)?|tune|capo|key|time(?: signature)?|tempo|bpm|chords?(?: used| shapes)?|strum(?:ming)?(?: pattern)?|rhythm|difficulty|level|legend|notes?|artist|album|author|composer|by|genre|year)\s*(?:\([^()]*\)\s*)?[:=]/i

export function isFact(line: string): boolean {
  return FACT.test(line)
}

const NO_TITLE = /^(tabbed|transcribed|arranged) by\b|https?:|www\.|--|^\W*$/i
const LONGEST_TITLE = 80

// The title a line gives: "Greensleeves", "Song - Artist", or "Title: Song".
export function titleIn(line: string): string | undefined {
  const text = line.replace(/^\s*(title|song)\s*:/i, '').trim()
  const isSentence = /[.!?:,]$/.test(text) && text.split(/\s+/).length > 5
  return isFact(text) ||
    NO_TITLE.test(text) ||
    text.length > LONGEST_TITLE ||
    isSentence
    ? undefined
    : text
}
