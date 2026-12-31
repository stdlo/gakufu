// What a song sounds as: each strum's strings, struck one after another in the
// shapes that stand over the song.

import {
  DEFAULT_VELOCITY,
  type Performance,
  type PerformedNote,
  type Sound,
} from '@gakufu/core'
import type { Song } from '@gakufu/song'
import type {
  PlayedPattern,
  PlayedSong,
  PlayedStroke,
  Struck,
} from '@gakufu/song/play'
import { MOST_NAMES } from '@gakufu/theory'
import { shapeOf, type ChordShown } from './chordShapes.ts'

// How long a hand takes from one string to the next.
const BETWEEN_STRINGS = 0.012

// How long a string sounds that is damped.
const DAMPED = 0.05

// How hard each stroke is, beside one with nothing said of it.
const HARDNESS: Record<Struck, number> = {
  down: 1,
  up: 0.85,
  downAccented: 1.25,
  upAccented: 1.15,
  downMuted: 0.5,
  upMuted: 0.5,
  muted: 0.5,
}

// A song's notes are written on no staff.
const NOWHERE = { part: 0, staff: 0, measure: 0, voice: 0, event: 0 }

// The keys or strings of a chord that sound together, and on what.
export type Keys = Pick<ChordShown, 'midis' | 'on'>

export function chordNotes(
  { midis, on }: Keys,
  sound: Sound,
  { start, end }: { start: number; end: number },
): PerformedNote[] {
  return midis.map((midi) => ({
    start,
    length: end - start,
    midi,
    instrument: on,
    sound,
    source: NOWHERE,
  }))
}

function strumNotes(
  { stroke, start, end }: Omit<PlayedStroke, 'chord'>,
  shown: Keys,
  sound: Sound,
): PerformedNote[] {
  const isMuted = /muted/i.test(stroke)
  const notes = chordNotes(shown, sound, { start, end })
  const struck = stroke.startsWith('up') ? notes.toReversed() : notes
  // A piano's keys go down together.
  const apart =
    shown.on === 'guitar'
      ? Math.min(BETWEEN_STRINGS, (end - start) / (2 * notes.length))
      : 0
  return struck.map((note, index) => {
    const length = note.length - index * apart
    return {
      ...note,
      start: start + index * apart,
      length: isMuted ? Math.min(DAMPED, length) : length,
      velocity: Math.round(DEFAULT_VELOCITY * HARDNESS[stroke]),
    }
  })
}

// A strum pattern on one chord.
export function patternNotes(
  { strokes }: PlayedPattern,
  shown: Keys,
  sound: Sound,
): PerformedNote[] {
  return strokes.flatMap((stroke) => strumNotes(stroke, shown, sound))
}

// The song from one of its chords on, which starts at 0. A chord with no known
// shape is silent.
export function performedSong(
  song: Song,
  { chords, strokes, length }: PlayedSong,
  from: number,
  { on, sound }: { on: ChordShown['on']; sound: Sound },
): Performance {
  const start = chords[from]?.start ?? 0
  const names = [...new Set(chords.map(({ name }) => name))]
  const shapes = new Map(
    names
      .slice(0, MOST_NAMES)
      .map((name) => [name, shapeOf(song, name, on)] as const),
  )
  const notes = strokes
    .filter(({ chord }) => chord >= from)
    .flatMap((stroke) => {
      const shown = shapes.get(chords[stroke.chord]?.name ?? '')
      if (!shown) return []
      return strumNotes(
        { ...stroke, start: stroke.start - start, end: stroke.end - start },
        shown,
        sound,
      )
    })
  return { notes, measures: [], pedals: [], length: length - start }
}
