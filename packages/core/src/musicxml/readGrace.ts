// Reads the small notes before a note. A file has each as a `note` of its
// own with no length, ahead of the note it leads to in its voice. They are
// kept until that note is read, and go on its event.

import { MOST_GRACE_NOTES, type GraceNotes, type Pitch } from '../model.ts'
import type { MeasureReader, RawSlur } from './rawPart.ts'
import { child, childText, type XmlElement } from './xml.ts'

// The small notes read in a voice, waiting for their note.
export type WaitingGrace = {
  pitches: Pitch[]
  slashed: boolean
  // The numbers of the slurs that start on one of them.
  slurStarts: string[]
  // The slurs that end on one of them, which then end on their note.
  slurStops: RawSlur[]
}

export function voiceOf(note: XmlElement): string {
  return childText(note, 'voice') ?? '1'
}

// Keeps a small note for the note it leads to. `pitch` is where it sounds,
// or undefined for one with no pitch.
export function keepGraceNote(
  reader: MeasureReader,
  note: XmlElement,
  pitch: Pitch | undefined,
): WaitingGrace | undefined {
  const { reporter } = reader.part
  if (!pitch) {
    reporter.dropped('Grace notes with no pitch, such as drums', reader.index)
    return undefined
  }
  if (child(note, 'chord')) {
    reporter.dropped(
      'Notes under another in a chord of grace notes',
      reader.index,
    )
    return undefined
  }
  const voice = voiceOf(note)
  const waiting = reader.grace.get(voice) ?? {
    pitches: [],
    slashed: child(note, 'grace')?.attributes['slash'] === 'yes',
    slurStarts: [],
    slurStops: [],
  }
  reader.grace.set(voice, waiting)
  if (waiting.pitches.length === MOST_GRACE_NOTES) {
    reporter.dropped(
      `Grace notes past ${MOST_GRACE_NOTES} before one note`,
      reader.index,
    )
    return undefined
  }
  waiting.pitches.push(pitch)
  return waiting
}

// The small notes that wait in a voice, which the note that takes them now
// has.
export function takeGrace(
  reader: MeasureReader,
  voice: string,
): WaitingGrace | undefined {
  const waiting = reader.grace.get(voice)
  reader.grace.delete(voice)
  return waiting?.pitches.length ? waiting : undefined
}

// The small notes as their note holds them.
export function graceOf(waiting: WaitingGrace, isSlurred: boolean): GraceNotes {
  return {
    pitches: waiting.pitches,
    ...(waiting.slashed && { slashed: true }),
    ...(isSlurred && { slurred: true }),
  }
}

// Reports the small notes that no note of their measure came after: those
// written after a note, which the model has no place for.
export function reportGraceLeft(reader: MeasureReader): void {
  const left = [...reader.grace.values()].reduce(
    (count, { pitches }) => count + pitches.length,
    0,
  )
  if (left > 0) {
    reader.part.reporter.dropped(
      'Grace notes with no note after them in their measure',
      reader.index,
      left,
    )
  }
}
