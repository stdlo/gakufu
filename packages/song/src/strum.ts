// A strum pattern: what the hand that strums does at each step, and how long a
// step is.

import {
  isOneOf,
  type StrumOnPage,
  type TimeSignature,
} from '@gakufu/core/chordText'
import { beatOf, quartersIn, type NoteValue } from '@gakufu/core'
import { kindOfSection } from './sections.ts'
import type { Section, Song } from './song.ts'

export const STROKES = [
  'down',
  // Over strings that are damped, so that it clicks and has no pitch.
  'downMuted',
  'downAccented',
  'up',
  'upMuted',
  'upAccented',
  // Struck on damped strings, with no way said.
  'muted',
  // Nothing is struck, and what sounds rings on.
  'ring',
  // Nothing is struck, and the strings are stopped.
  'rest',
] as const

// A stroke, or the number a page has for one that is not known here.
export type Stroke = (typeof STROKES)[number] | { code: number }

// The notes a step may be, as part of a whole note.
export const DIVISIONS = [4, 8, 16] as const

export type StrumPattern = {
  // What of the song it is for, as it is written: "Whole song", or "Intro,
  // Verse". It is empty where nothing is said.
  part: string
  // Beats a minute, as the song's own.
  tempo?: number
  division: (typeof DIVISIONS)[number]
  // Three steps last as long as two others would.
  triplets?: boolean
  strokes: Stroke[]
}

// Ultimate Guitar's numbers for the strokes, as the scripts and the picture of
// its own pages have them: 1 is an arrow down and 101 one up, with a small
// cross over it for 2 and 102 and a small ">" for 3 and 103. 201 is a cross
// alone, 202 is left empty, and 203 is two upright bars. Its player strikes
// damped strings at 201, lets the stroke before go on through 202, and is
// silent at 203.
const SITE_STROKES = new Map<number, Stroke>([
  [1, 'down'],
  [2, 'downMuted'],
  [3, 'downAccented'],
  [101, 'up'],
  [102, 'upMuted'],
  [103, 'upAccented'],
  [201, 'muted'],
  [202, 'ring'],
  [203, 'rest'],
])

// A pattern as a tab's page has it, or none for one that can't be read, as in
// steps of a length that the site is not known to have.
export function patternOnPage(
  strum: StrumOnPage | null,
): StrumPattern | undefined {
  if (!strum) return undefined
  const { part, tempo, division, triplets, codes } = strum
  if (!isOneOf(division, DIVISIONS)) return undefined
  return {
    part,
    ...(tempo > 0 && { tempo }),
    division,
    ...(triplets && { triplets }),
    strokes: codes.map((code) => SITE_STROKES.get(code) ?? { code }),
  }
}

// How many steps of a pattern there are in a quarter note.
export function stepsInQuarter({
  division,
  triplets,
}: Pick<StrumPattern, 'division' | 'triplets'>): number {
  return (division / 4) * (triplets ? 1.5 : 1)
}

// What is said between two beats, by the twelfths of a beat after the first,
// which has its number: "1 e & a", and in triplets "1 trip let". They are also
// counted "1 & a", which is read as sixteenths with the "e" left out.
const IN_FOURTHS = new Map([
  [3, 'e'],
  [6, '&'],
  [9, 'a'],
])
const IN_THIRDS = new Map([
  [4, 'trip'],
  [8, 'let'],
])

export type CountedStep = {
  stroke: Stroke
  // What a player says at it. It is empty where nothing is said.
  count: string
}

// The steps of a pattern as they are felt in a time, a beat at a time: three
// eighths together in 6/8, and two beats where triplets go over both.
export function beatsOf(
  pattern: Pick<StrumPattern, 'division' | 'triplets' | 'strokes'>,
  { beats, beatType }: TimeSignature,
): CountedStep[][] {
  const { strokes, triplets } = pattern
  const stepsInBeat = (stepsInQuarter(pattern) * 4) / beatType
  const between = triplets ? IN_THIRDS : IN_FOURTHS
  const steps = strokes.map((stroke, step): CountedStep => {
    const twelfths = Math.round((step * 12) / stepsInBeat)
    const part = twelfths % 12
    const beat = (Math.floor(twelfths / 12) % beats) + 1
    const count = part === 0 ? String(beat) : (between.get(part) ?? '')
    return { stroke, count }
  })
  const isInThrees = beatType === 8 && beats % 3 === 0
  let size = stepsInBeat * (isInThrees ? 3 : 1)
  while (!Number.isInteger(size)) size *= 2
  return Array.from({ length: Math.ceil(steps.length / size) }, (_, index) =>
    steps.slice(index * size, (index + 1) * size),
  )
}

const WHOLE_SONG = /\b(?:whole|all|entire|main|every)\b/i

// The words of a name in small letters, with a space round each. "Pre-Chorus"
// is one word, for it is no chorus.
function wordsOf(text: string): string {
  const words = text.toLowerCase().replaceAll(/[^\p{L}\p{N}-]+/gu, ' ')
  return ` ${words.replaceAll(/\b(pre|post) (?=chorus)/g, '$1-').trim()} `
}

// The first pattern whose part names a section, one or several, as "Verses"
// does.
function namedFor(strums: StrumPattern[], name: string) {
  const named = wordsOf(name).trim()
  if (named === '') return undefined
  const names = ['', 's', 'es'].map((ending) => ` ${named}${ending} `)
  return strums.find(({ part }) => {
    const words = wordsOf(part)
    return names.some((each) => words.includes(each))
  })
}

// The pattern a section is strummed in: one whose part names it, as "Verse 2"
// or as any verse, or else the one for the whole song, or the first there is.
export function strumFor(
  { strums = [] }: Pick<Song, 'strums'>,
  { name = '' }: Pick<Section, 'name'>,
): StrumPattern | undefined {
  return (
    namedFor(strums, name) ??
    namedFor(strums, kindOfSection(name)) ??
    strums.find(({ part }) => part === '' || WHOLE_SONG.test(part)) ??
    strums[0]
  )
}

// The tempo a song is played at in a pattern, in quarter notes a minute, as a
// score counts it: the pattern's own, or else the song's, where either says one.
export function quarterTempoIn(
  song: Pick<Song, 'tempo' | 'time' | 'strums'>,
  pattern: StrumPattern | undefined,
): number | undefined {
  const tempo = pattern?.tempo ?? song.tempo
  return tempo && tempo * quartersIn(beatIn(song))
}

// The tempo to know before a song begins: its own, or else the one that all its
// patterns have.
export function tempoOf({
  tempo,
  strums = [],
}: Pick<Song, 'tempo' | 'strums'>): number | undefined {
  const [first] = strums
  const isShared = strums.every((pattern) => pattern.tempo === first?.tempo)
  return tempo ?? (isShared ? first?.tempo : undefined)
}

// The time signature a song is in: its own, or the one its first pattern fills
// measures of, or else 4/4.
export function timeOf({
  time,
  strums: [pattern] = [],
}: Pick<Song, 'time' | 'strums'>): TimeSignature {
  if (time) return time
  const quarters = pattern
    ? pattern.strokes.length / stepsInQuarter(pattern)
    : 4
  const isInThrees = quarters % 3 === 0 && quarters % 4 !== 0
  return { beats: isInThrees ? 3 : 4, beatType: 4 }
}

// The note a song's tempo counts, which is one beat of its time: a dotted
// quarter in 6/8.
export function beatIn(song: Pick<Song, 'time' | 'strums'>): NoteValue {
  return beatOf(timeOf(song))
}
