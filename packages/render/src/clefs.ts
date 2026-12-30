// The clefs drawn among a measure's notes and at its end.

import { clefAt, eventStarts, type Clef, type StaffMeasure } from '@gakufu/core'
import {
  BoundingBox,
  ClefNote,
  NoteSubGroup,
  type StaveNote,
} from 'vexflow/bravura'
import { SPACE } from './space.ts'

// An octave clef is drawn as a treble clef, with or without its 8.
export function vexClef(clef: Clef): 'treble' | 'bass' {
  return clef === 'bass' ? 'bass' : 'treble'
}

// The small 8 under a guitar's clef and over a soprano recorder's.
const OCTAVE_MARK: Partial<Record<Clef, string>> = {
  treble8vb: '8vb',
  treble8va: '8va',
}

export function octaveMark(clef: Clef, isShown: boolean): string | undefined {
  return isShown ? OCTAVE_MARK[clef] : undefined
}

// Where each printed note or rest of a measure starts and which it is, the
// earliest first, and of those that start together the first voice's first.
function printedEvents(
  measure: StaffMeasure,
): { start: number; voice: number; event: number }[] {
  return measure.voices
    .flatMap((voice, voiceIndex) => {
      const starts = eventStarts(voice)
      return voice.events.flatMap(({ hidden }, event) =>
        hidden ? [] : [{ start: starts[event] ?? 0, voice: voiceIndex, event }],
      )
    })
    .toSorted((a, b) => a.start - b.start)
}

// The clef the last note or rest of a measure is read under, which is the
// last one the measure shows. A clef the staff changes to after that note
// starts is drawn before the barline, as a clef for the next measure is.
export function lastShownClef(measure: StaffMeasure): Clef {
  return clefAt(measure, printedEvents(measure).at(-1)?.start ?? 0)
}

// The room between a clef and the note after it: a staff space, as LilyPond
// keeps between a clef and the next note.
const CLEF_TO_NOTE = SPACE

// A small clef before a note, drawn in a group of its own so that it can be
// told on the page from the note it is drawn with.
class ClefBefore extends NoteSubGroup {
  override draw(): void {
    const ctx = this.checkContext()
    ctx.openGroup('clef-change')
    super.draw()
    ctx.closeGroup()
  }

  // VexFlow leaves this group at the corner of the page as far as boxes go,
  // and a note's box is stretched to its modifiers'. The clef is the staff's
  // and not the note's, so this one is on the note's head, and a note is as
  // wide with a clef before it as without.
  override getBoundingBox(): BoundingBox {
    const note = this.checkAttachedNote()
    return new BoundingBox(note.getAbsoluteX(), note.getYs()[0] ?? 0, 0, 0)
  }
}

// Draws each clef a measure changes to, small, before the first note or rest
// that starts at or after the change. VexFlow keeps room for it there, left of
// the note's accidentals. A change that another follows before any note is
// read under it is not drawn.
export function addClefChanges(
  measure: StaffMeasure,
  notes: StaveNote[][],
  hasOctaveMarks: boolean,
): void {
  const changes = measure.clefChanges ?? []
  if (changes.length === 0) return
  const printed = printedEvents(measure)
  changes.forEach(({ at, clef }, index) => {
    const first = printed.find(({ start }) => start >= at)
    const next = changes[index + 1]
    if (!first || (next && next.at <= first.start)) return
    const small = new ClefNote(
      vexClef(clef),
      'small',
      octaveMark(clef, hasOctaveMarks),
    )
    small.setWidth(small.getClef().getWidth() + CLEF_TO_NOTE)
    notes[first.voice]?.[first.event]?.addModifier(new ClefBefore([small]), 0)
  })
}
