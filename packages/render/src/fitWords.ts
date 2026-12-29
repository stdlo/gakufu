// Fitting the words of a measure that is wider than a line of the page, by
// setting them in narrower rows. Only what is drawn changes, not the score.

import {
  joinLyrics,
  type Event,
  type Lyric,
  type Score,
  type StaffMeasure,
  type Voice,
} from '@gakufu/core'
import { lyricRows, ROW_BREAK } from './lyrics.ts'
import { staffSlots } from './staff.ts'

// How many letters a row may have, tried one after another: a word that is
// longer has a row to itself.
export const ROW_LENGTHS = [15, 12, 9, 1]

// Whether something is drawn at a rest besides the one centred rest.
function isMarked(event: Event): boolean {
  const { chordSymbol, words, dynamic, lyrics, fermata } = event
  return Boolean(chordSymbol || words || dynamic || lyrics || fermata)
}

// The words of a voice of rests, together under the chord name they are sung
// to, or under the first of them, and no rest that has nothing at it. It is
// drawn as one rest, so there are no notes for each word to stand under.
function gathered(events: Event[]): Event[] {
  const lyrics = new Map<number, Lyric[]>()
  let under: number | undefined
  events.forEach((event, index) => {
    const isStart = event.chordSymbol !== undefined
    if (isStart || (under === undefined && event.lyrics)) under = index
    if (under === undefined) return
    const own = lyrics.get(under) ?? []
    for (const lyric of event.lyrics ?? []) {
      const at = own.findIndex(({ verse }) => verse === lyric.verse)
      const before = own[at]
      if (before) own[at] = { verse: lyric.verse, ...joinLyrics(before, lyric) }
      else own.push(lyric)
    }
    lyrics.set(under, own)
  })
  const drawn = events
    .map(({ lyrics: _, ...event }, index): Event => {
      const own = lyrics.get(index) ?? []
      return own.length > 0 ? { ...event, lyrics: own } : event
    })
    .filter(isMarked)
  return drawn.length > 0 ? drawn : events
}

function inRows({ events }: Voice, longest: number): Voice {
  const areRests = events.every(({ notes }) => notes.length === 0)
  return {
    events: (areRests ? gathered(events) : events).map((event) =>
      event.lyrics
        ? {
            ...event,
            lyrics: event.lyrics.map((lyric) => ({
              ...lyric,
              text: lyricRows(lyric.text, longest).join(ROW_BREAK),
            })),
          }
        : event,
    ),
  }
}

export function hasWords({ voices }: StaffMeasure): boolean {
  return voices.some(({ events }) => events.some(({ lyrics }) => lyrics))
}

// The measure with its words in rows of about so many letters.
export function withWordsInRows(
  measure: StaffMeasure,
  longest: number,
): StaffMeasure {
  return hasWords(measure)
    ? {
        ...measure,
        voices: measure.voices.map((voice) => inRows(voice, longest)),
      }
    : measure
}

// The score with other staves in some of its measures, given from the top
// staff down.
export function withStaves(
  score: Score,
  changed: Map<number, StaffMeasure[]>,
): Score {
  const slots = staffSlots(score)
  return {
    ...score,
    parts: score.parts.map((part, partIndex) => ({
      ...part,
      staves: part.staves.map((staff, staffIndex) => {
        const slot = slots.findIndex(
          (one) => one.part === partIndex && one.staff === staffIndex,
        )
        return {
          ...staff,
          measures: staff.measures.map(
            (measure, index) => changed.get(index)?.[slot] ?? measure,
          ),
        }
      }),
    })),
  }
}
