// Where the drawn notes are, so clicks and cursors can be placed on them.

import {
  eventStarts,
  measureTicks,
  type MeasureMeta,
  type StaffMeasure,
} from '@gakufu/core'
import type { Stave, StaveNote } from 'vexflow/bravura'
import type { Box } from './clearance.ts'
import type { EngravedText } from './engrave.ts'

export type EventGeometry = {
  // The middle of the notehead, and the box around the whole note.
  x: number
  left: number
  right: number
  top: number
  bottom: number
}

// Something written at an event besides its notes: a word of a verse, a chord
// symbol, or a finger of either hand.
export type WrittenKind = 'word' | 'chordSymbol' | 'finger'

export type TextGeometry = {
  kind: WrittenKind
  verse?: number
  voice: number
  event: number
  box: Box
}

export type StaffGeometry = {
  // The y of the top staff line, and the distance between two lines.
  top: number
  spacing: number
  // For each voice, each event.
  voices: EventGeometry[][]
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

export function eventGeometry(note: StaveNote): EventGeometry {
  const box = note.getBoundingBox()
  return {
    x: (note.getNoteHeadBeginX() + note.getNoteHeadEndX()) / 2,
    left: box.getX(),
    right: box.getX() + box.getW(),
    top: box.getY(),
    bottom: box.getY() + box.getH(),
  }
}

export function textGeometry(text: EngravedText): TextGeometry {
  const { verse, voice, event, note } = text
  return {
    kind: verse === undefined ? 'chordSymbol' : 'word',
    ...(verse !== undefined && { verse }),
    voice,
    event,
    box: note.drawnBox(),
  }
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
