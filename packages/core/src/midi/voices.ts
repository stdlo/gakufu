// Sorts the notes of a staff into its voices. In one voice, each chord
// starts and ends as one, and none overlaps the next.

import type { PlacedNote } from './grid.ts'

export type Chord = { start: number; end: number; midis: number[] }

// The notes that start together as chords, one for each end among them, the
// highest first.
function chordsOf(notes: PlacedNote[]): Chord[][] {
  const starts = Map.groupBy(notes, ({ start }) => start)
  return [...starts]
    .toSorted(([a], [b]) => a - b)
    .map(([start, together]) =>
      [...Map.groupBy(together, ({ end }) => end)]
        .map(([end, chord]) => ({
          start,
          end,
          midis: chord.map(({ midi }) => midi).toSorted((a, b) => a - b),
        }))
        .toSorted((a, b) => (b.midis.at(-1) ?? 0) - (a.midis.at(-1) ?? 0)),
    )
}

function averageMidi(chords: Chord[]): number {
  const midis = chords.flatMap((chord) => chord.midis)
  return midis.reduce((sum, midi) => sum + midi, 0) / midis.length
}

// Puts a chord where a voice is free for it. When none is, it joins the chord
// that starts with it and is nearest in length, or cuts short the one that
// would end first: that keeps every note, but not every length. Returns
// whether it was so.
function addChord(voices: Chord[][], chord: Chord): boolean {
  const free = voices.find((voice) => (voice.at(-1)?.end ?? 0) <= chord.start)
  if (free) {
    free.push(chord)
    return false
  }
  const held = voices.flatMap((voice) => {
    const last = voice.at(-1)
    return last ? [{ voice, last }] : []
  })
  const [together] = held
    .filter(({ last }) => last.start === chord.start)
    .toSorted(
      (a, b) =>
        Math.abs(a.last.end - chord.end) - Math.abs(b.last.end - chord.end),
    )
  if (together) {
    together.last.midis.push(...chord.midis)
    together.last.midis.sort((a, b) => a - b)
    return true
  }
  const [soonest] = held.toSorted((a, b) => a.last.end - b.last.end)
  if (soonest) {
    soonest.last.end = chord.start
    soonest.voice.push(chord)
  }
  return true
}

// `onReshaped` is told of each chord that would have needed a third voice.
export function inTwoVoices(
  notes: PlacedNote[],
  onReshaped: (chord: Chord) => void,
): [Chord[], Chord[]] {
  const upper: Chord[] = []
  const lower: Chord[] = []
  // Chords that overlap, one with the next, are sorted as one passage, and
  // the voice that lies higher in it is the upper one.
  let passage: [Chord[], Chord[]] = [[], []]
  let end = 0
  const finish = () => {
    const [first, second] = passage
    const isCrossed =
      second.length > 0 && averageMidi(second) > averageMidi(first)
    upper.push(...(isCrossed ? second : first))
    lower.push(...(isCrossed ? first : second))
    passage = [[], []]
  }
  for (const together of chordsOf(notes)) {
    if ((together[0]?.start ?? 0) >= end) finish()
    for (const chord of together) {
      end = Math.max(end, chord.end)
      if (addChord(passage, chord)) onReshaped(chord)
    }
  }
  finish()
  return [upper, lower]
}

// The notes of a staff as one voice. Those that start together are one
// chord, as long as the longest of them, and a chord still sounding when
// the next one starts ends there.
export function inOneVoice(notes: PlacedNote[]): Chord[] {
  const chords = [...Map.groupBy(notes, ({ start }) => start)]
    .toSorted(([a], [b]) => a - b)
    .map(([start, together]) => ({
      start,
      end: Math.max(...together.map(({ end }) => end)),
      midis: together.map(({ midi }) => midi).toSorted((a, b) => a - b),
    }))
  return chords.map((chord, index) => ({
    ...chord,
    end: Math.min(chord.end, chords[index + 1]?.start ?? chord.end),
  }))
}
