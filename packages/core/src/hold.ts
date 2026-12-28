// Holding the chord of a measure for one measure more, and for one less.

import { produce } from 'immer'
import { deleteMeasures, insertMeasures } from './measures.ts'
import {
  measureMetaAt,
  SPANS,
  type Event,
  type Lyric,
  type Score,
  type StaffMeasure,
} from './model.ts'
import { midiNumber } from './pitch.ts'
import { repairAtMeasure } from './repair.ts'

// An event played once more, with no words, no new dynamic, and no mark that
// runs on from it to another.
function playedAgain(event: Event): Event {
  const again = structuredClone(event)
  delete again.lyrics
  delete again.dynamic
  for (const { start, end } of SPANS) {
    delete again[start]
    delete again[end]
  }
  return again
}

// Adds a measure after this one that plays it again without its words, in
// every part. A pickup is too short to be held.
export function holdMeasure(score: Score, measure: number): Score {
  if (measureMetaAt(score, measure).pickup) return score
  const longer = produce(insertMeasures(score, measure + 1, 1), (draft) => {
    draft.parts.forEach((part, partIndex) =>
      part.staves.forEach((staff, staffIndex) => {
        const held = score.parts[partIndex]?.staves[staffIndex]?.measures
        const added = staff.measures[measure + 1]
        if (!added) return
        added.voices = (held?.[measure]?.voices ?? []).map(({ events }) => ({
          events: events.map(playedAgain),
        }))
      }),
    )
  })
  return repairAtMeasure(longer, measure + 2)
}

function chordNames({ voices }: StaffMeasure): string[] {
  return voices.flatMap(({ events }) =>
    events.flatMap(({ chordSymbol }) => chordSymbol ?? []),
  )
}

// What each event of a measure sounds, and nothing for its rests.
function sounds({ voices }: StaffMeasure): string[] {
  return voices.flatMap(({ events }) =>
    events
      .filter(({ notes }) => notes.length > 0)
      .map(({ notes }) => notes.map(midiNumber).join(' ')),
  )
}

// Whether all of a list is the last of the one before it, or the whole list
// once more.
function goesOnWith(before: string[], after: string[]): boolean {
  return (
    after.every((one) => one === before.at(-1)) ||
    after.join('\n') === before.join('\n')
  )
}

// Whether a measure only goes on with what the one before it plays: its last
// chord, or all of it again.
function isHeldOn(measure: StaffMeasure, next: StaffMeasure): boolean {
  return (
    goesOnWith(chordNames(measure), chordNames(next)) &&
    goesOnWith(sounds(measure), sounds(next))
  )
}

function lyricsIn(measure: StaffMeasure | undefined, voice: number): Lyric[] {
  const events = measure?.voices[voice]?.events ?? []
  return events.flatMap(({ lyrics }) => lyrics ?? [])
}

// Words sung after those an event has, together under it.
function addLyrics(event: Event, more: Lyric[]): void {
  const lyrics = event.lyrics ?? []
  for (const { verse, text, hyphenAfter } of more) {
    const before = lyrics.find((lyric) => lyric.verse === verse)
    if (before) {
      before.text += (before.hyphenAfter ? '-' : ' ') + text
      if (hyphenAfter) before.hyphenAfter = true
      else delete before.hyphenAfter
    } else lyrics.push({ verse, text, ...(hyphenAfter && { hyphenAfter }) })
  }
  if (lyrics.length > 0) event.lyrics = lyrics
}

// Takes away the measure after this one when it only goes on with what this
// one plays. Its words are kept, under the last event of this measure. The
// score is returned as it was when the next measure is anything else.
export function shortenHold(score: Score, measure: number): Score {
  const staves = score.parts.flatMap((part) => part.staves)
  const isHeld = staves.every(({ measures }) => {
    const [here, next] = measures.slice(measure, measure + 2)
    return here && next && isHeldOn(here, next)
  })
  const hasChord = staves.some(({ measures }) => {
    const next = measures[measure + 1]
    return next && chordNames(next).length + sounds(next).length > 0
  })
  if (!isHeld || !hasChord) return score
  const withWords = produce(score, (draft) => {
    for (const { measures } of draft.parts.flatMap((part) => part.staves)) {
      measures[measure]?.voices.forEach(({ events }, voice) => {
        const last = events.at(-1)
        if (last) addLyrics(last, lyricsIn(measures[measure + 1], voice))
      })
    }
  })
  return deleteMeasures(withWords, measure + 1, 1)
}
