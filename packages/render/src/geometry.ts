// Where the drawn notes are, so clicks and cursors can be placed on them.

import {
  eventStarts,
  measureTicks,
  type MeasureMeta,
  type StaffMeasure,
} from '@gakufu/core'
import type { Stave, StaveNote } from 'vexflow/bravura'
import type { Box } from './clearance.ts'
import type { EngravedStaff } from './engrave.ts'

export type EventGeometry = {
  // The middle of the notehead, and the box around the whole note.
  x: number
  left: number
  right: number
  top: number
  bottom: number
  // Where the letters of its dynamic start and end, where it has one.
  letters?: { left: number; right: number } | undefined
}

// Something written at an event besides its notes: a word of a verse, a chord
// symbol, or a finger of either hand.
export type WrittenKind = 'word' | 'chordSymbol' | 'finger'

export type TextGeometry = {
  kind: WrittenKind
  verse?: number
  voice: number
  event: number
  // Which of the event's notes a finger is for.
  note?: number | undefined
  box: Box
}

export type StaffGeometry = {
  // The y of the top staff line, and the distance between two lines.
  top: number
  spacing: number
  // The y of its last line, or of its tablature's where it has any.
  bottom: number
  // For each voice, each event.
  voices: EventGeometry[][]
  // What is written at its events, once it is drawn.
  texts: TextGeometry[]
}

export type MeasureGeometry = {
  measure: number
  left: number
  right: number
  // Where the notes start and end, inside the clef and the barlines.
  noteStart: number
  noteEnd: number
  staves: StaffGeometry[]
}

export type SystemGeometry = { height: number; measures: MeasureGeometry[] }

// The middle of a note's heads across the page.
export function headMiddle(note: StaveNote): number {
  return (note.getNoteHeadBeginX() + note.getNoteHeadEndX()) / 2
}

export function eventGeometry(note: StaveNote): EventGeometry {
  const box = note.getBoundingBox()
  return {
    x: headMiddle(note),
    left: box.getX(),
    right: box.getX() + box.getW(),
    top: box.getY(),
    bottom: box.getY() + box.getH(),
  }
}

// The same notes on a staff further down the page, with nothing written at them
// yet.
export function movedGeometry(staff: StaffGeometry, by: number): StaffGeometry {
  return {
    ...staff,
    top: staff.top + by,
    bottom: staff.bottom + by,
    texts: [],
    voices: staff.voices.map((events) =>
      events.map((event) => ({
        ...event,
        top: event.top + by,
        bottom: event.bottom + by,
      })),
    ),
  }
}

// The words and chord symbols of a measure of one staff, once they are drawn.
export function textsOf({ syllables, text }: EngravedStaff): TextGeometry[] {
  const words = syllables.flatMap((events, voice) =>
    events.flatMap((own, event) =>
      own.flatMap(({ verse, rows }) =>
        rows.map((row): TextGeometry => {
          return { kind: 'word', verse, voice, event, box: row.drawnBox() }
        }),
      ),
    ),
  )
  const chordSymbols = text.chordNames.flatMap((names, voice) =>
    names.flatMap((name, event): TextGeometry[] =>
      name ? [{ kind: 'chordSymbol', voice, event, box: name.drawnBox() }] : [],
    ),
  )
  return [...words, ...chordSymbols]
}

// A measure drawn as one centred rest still has its events, so each
// gets a place across the measure by when it starts.
export function spreadGeometry(
  measure: StaffMeasure,
  meta: MeasureMeta,
  stave: Stave,
): EventGeometry[][] {
  const whole = measureTicks(meta.time)
  const from = stave.getNoteStartX()
  const to = stave.getNoteEndX()
  return measure.voices.map((voice) =>
    eventStarts(voice)
      .slice(0, -1)
      .map((start) => {
        const x = from + (Math.min(start, whole) / whole) * (to - from)
        return {
          x,
          left: x - 6,
          right: x + 6,
          top: stave.getYForLine(0),
          bottom: stave.getYForLine(4),
        }
      }),
  )
}
