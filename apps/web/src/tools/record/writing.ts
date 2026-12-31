// A take as written music and as a MIDI file, once it has its beats.

import {
  beatOf,
  exportTakeMidi,
  likelyKey,
  newTakeScore,
  quartersIn,
  type KeySignature,
  type TimeSignature,
  type WrittenTake,
} from '@gakufu/core'
import {
  guessedBeats,
  inBeats,
  nearTempo,
  timeOfBeat,
  type BeatMap,
} from '@gakufu/tools'
import type { Worked } from './takes.ts'

// Played this much faster or slower somewhere than on the whole, it is said to
// be written at one tempo.
const UNEVEN = 0.06

export const TIMES: TimeSignature[] = [
  { beats: 2, beatType: 4 },
  { beats: 3, beatType: 4 },
  { beats: 4, beatType: 4 },
  { beats: 6, beatType: 8 },
]

// How many quarters a beat lasts, and how many beats a measure has: in six-eight
// there are two of three eighths.
export function quartersInBeat(time: TimeSignature): number {
  return quartersIn(beatOf(time))
}

export function beatsInMeasure(time: TimeSignature): number {
  return (time.beats * 4) / time.beatType / quartersInBeat(time)
}

export function beatsOf({ beats, pace, notes }: Worked): BeatMap {
  if (beats) return beats
  const guessed = guessedBeats(notes)
  return pace === undefined ? guessed : nearTempo(guessed, pace)
}

export function keyOf({ key, notes }: Worked): KeySignature {
  return key ?? likelyKey(notes.map(({ midi }) => midi))
}

// The tempo from each mark of a map on, in beats a minute.
function temposOf(map: BeatMap): { from: number; tempo: number }[] {
  return map.marks.map(({ beat, time }, index) => {
    const next = map.marks[index + 1]
    const tempo = next
      ? (60 * (next.beat - beat)) / (next.time - time)
      : map.tempo
    return { from: beat, tempo }
  })
}

// One tempo for all of a take: its beats over the time they take.
export function tempoOf({ notes }: Worked, map: BeatMap): number {
  const beats = inBeats(notes, map).map(({ start }) => start)
  const first = Math.floor(Math.min(...beats))
  const last = Math.max(first + 1, Math.ceil(Math.max(...beats)))
  const seconds = timeOfBeat(map, last) - timeOfBeat(map, first)
  return Math.round((60 * (last - first)) / seconds)
}

export type WrittenMusic = WrittenTake & {
  // In beats a minute.
  tempo: number
  // It was played faster and slower than it is written.
  isUneven: boolean
}

export function writtenMusic(worked: Worked, id: string): WrittenMusic {
  const { notes, time, grid, title, instrument } = worked
  const map = beatsOf(worked)
  const tempo = tempoOf(worked, map)
  const quarters = quartersInBeat(time)
  const even = inBeats(notes, map).map((note) => ({
    ...note,
    start: (note.start * 60) / tempo,
    end: (note.end * 60) / tempo,
  }))
  const written = newTakeScore(
    { notes: even, tempo: tempo * quarters, grid },
    { id, title, instrument, key: keyOf(worked), time },
  )
  const isUneven = temposOf(map).some(
    ({ tempo: there }) => Math.abs(there / tempo - 1) > UNEVEN,
  )
  return { ...written, tempo, isUneven }
}

export function midiOf(worked: Worked): Uint8Array<ArrayBuffer> {
  const { notes, time, grid, title, instrument } = worked
  const map = beatsOf(worked)
  const quarters = quartersInBeat(time)
  return exportTakeMidi({
    title,
    instrument,
    key: keyOf(worked),
    time,
    grid,
    notes: inBeats(notes, map).map((note) => ({
      ...note,
      start: note.start * quarters,
      end: note.end * quarters,
    })),
    tempos: temposOf(map).map(({ from, tempo }) => ({
      from: from * quarters,
      tempo: tempo * quarters,
    })),
  })
}
