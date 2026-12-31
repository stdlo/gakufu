// What a transcriber heard in a recording, made into the notes of a take.
// A model that hears chords also hears notes that were not played, and the
// same note twice; most of those are told by how sure it was, and by what
// the instrument can play.

import type { Part } from '../model.ts'
import { instrumentRange, mostAtOnce } from './range.ts'
import type { PlayedNote } from './take.ts'

// A note as a transcriber heard it, with its times in seconds.
export type TranscribedNote = {
  midi: number
  start: number
  end: number
  // How sure the transcriber was that the note sounds, from 0 to 1,
  confidence: number
  // and that it was struck, plucked, or tongued where it starts.
  attack: number
}

// A note heard with less confidence than this is left out. On a simple
// two-hand piano piece and on guitar chords, three in four of the notes
// under it were never played, against one in sixteen of those over it.
const LEAST_CONFIDENCE = 0.45
// A note kept with less than this is one to look at: a third of those
// were never played, against one in twenty of the rest.
const SURE_CONFIDENCE = 0.5
// A note that starts as one of the same pitch ends, within this many
// seconds, and with an attack under this, is that note still sounding. On
// the same recordings no note played again had so weak an attack, and
// most of those heard twice did.
const AGAIN_SECONDS = 0.03
const CLEAR_ATTACK = 0.7
// The strings of a guitar that are struck together hide one another, and each
// is heard with less confidence than it would be alone. So a note that starts
// within this many seconds of at least this many others heard well is taken for
// part of their chord with less of both. In guitar chords, recorded and made,
// four in five of those heard between the two confidences were played, and
// under this one more were not than were.
const STRUM_SECONDS = 0.06
const STRUM_OTHERS = 2
const STRUM_CONFIDENCE = 0.4
const STRUM_ATTACK = 0.5
// Notes that sound together for no longer than this follow each other.
const OVERLAP_SECONDS = 0.05

type Heard = TranscribedNote & { isStrummed: boolean }

// Whether a note was struck with others of a guitar's chord.
function isStrummed(note: TranscribedNote, heard: TranscribedNote[]): boolean {
  if (note.attack < STRUM_ATTACK) return false
  const others = heard.filter(
    ({ midi, start, confidence }) =>
      midi !== note.midi &&
      Math.abs(start - note.start) <= STRUM_SECONDS &&
      confidence >= LEAST_CONFIDENCE,
  )
  return others.length >= STRUM_OTHERS
}

// A note heard twice in a row, as one, which is as sure as the surer.
function heldNotes(notes: Heard[]): Heard[] {
  const last = new Map<number, Heard>()
  return notes
    .toSorted((a, b) => a.start - b.start)
    .flatMap((note) => {
      const before = last.get(note.midi)
      const isHeldOn =
        before !== undefined &&
        note.start - before.end <= AGAIN_SECONDS &&
        note.attack < CLEAR_ATTACK &&
        !note.isStrummed
      if (isHeldOn) {
        before.end = Math.max(before.end, note.end)
        before.confidence = Math.max(before.confidence, note.confidence)
        return []
      }
      const own = { ...note }
      last.set(note.midi, own)
      return [own]
    })
}

// The most of these notes that sound at one moment within a stretch of
// time, not counting those there for only a moment of it.
function mostTogether(
  notes: TranscribedNote[],
  from: number,
  to: number,
): number {
  const edges = notes
    .map((note) => ({
      from: Math.max(note.start, from),
      to: Math.min(note.end, to),
    }))
    .filter((shared) => shared.to - shared.from > OVERLAP_SECONDS)
    .flatMap((shared) => [
      { time: shared.from, change: 1 },
      { time: shared.to, change: -1 },
    ])
    // Where one ends as another starts, the ending comes first.
    .toSorted((a, b) => a.time - b.time || a.change - b.change)
  let together = 0
  let most = 0
  for (const { change } of edges) {
    together += change
    most = Math.max(most, together)
  }
  return most
}

// No more notes at once than the instrument can sound: where more were
// heard, the ones heard with the most confidence are kept.
function playable(notes: TranscribedNote[], atOnce: number): TranscribedNote[] {
  if (atOnce === Infinity) return notes
  const kept: TranscribedNote[] = []
  for (const note of notes.toSorted((a, b) => b.confidence - a.confidence)) {
    if (mostTogether(kept, note.start, note.end) < atOnce) kept.push(note)
  }
  return kept.toSorted((a, b) => a.start - b.start || a.midi - b.midi)
}

// The notes played on a part's instrument, as far as a transcription
// tells: within its range, each note once, no more at once than it can
// play, and without those heard with too little confidence. The ones to
// look at are marked unsure.
export function playedNotes(
  heard: TranscribedNote[],
  part: Part,
): PlayedNote[] {
  const { lowest, highest } = instrumentRange(part)
  const inRange = heard.filter(({ midi }) => midi >= lowest && midi <= highest)
  const hasStrums = part.instrument === 'guitar'
  const struck = inRange.map((note) => ({
    ...note,
    isStrummed: hasStrums && isStrummed(note, inRange),
  }))
  const clear = heldNotes(struck).filter(
    (note) =>
      note.confidence >=
      (note.isStrummed ? STRUM_CONFIDENCE : LEAST_CONFIDENCE),
  )
  return playable(clear, mostAtOnce(part)).map(
    ({ midi, start, end, confidence }) => ({
      midi,
      start,
      end,
      ...(confidence < SURE_CONFIDENCE ? { isUnsure: true } : {}),
    }),
  )
}
