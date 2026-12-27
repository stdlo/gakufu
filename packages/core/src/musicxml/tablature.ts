// The strings and frets of a tablature staff. Its notes are those of the
// staff above it, so it is not read as music of its own: only where its
// notes are played on the neck is taken from it.

import type { Event, Part } from '../model.ts'
import { midiNumber } from '../pitch.ts'
import { tabPositions, type TabPosition } from '../staff.ts'
import type { FrettedNote, RawEvent, RawMeasure } from './rawPart.ts'
import type { Reporter } from './report.ts'

// Puts the strings and frets of the tablature on the notes of a guitar's
// staff, where they differ from those the model works out by itself.
export function applyTablature(
  part: Part,
  measures: RawMeasure[],
  reporter: Reporter,
): void {
  for (const [index, { staves, fretted }] of measures.entries()) {
    const events = staves[0] ?? []
    const placed = new Set<FrettedNote>()
    for (const raw of events) {
      const positions = positionsOf(raw, fretted, placed)
      const usual = tabPositions(raw.event.notes, part.tuning ?? [], part.capo)
      const isUsual = positions.every(
        (position, i) =>
          !position ||
          (position.string === usual[i]?.string &&
            position.fret === usual[i].fret),
      )
      if (!isUsual) setPositions(raw.event, positions)
    }
    const lost = fretted.filter((note) => !placed.has(note)).length
    if (lost > 0) {
      reporter.dropped(
        'Tablature that is not on the staff above it',
        index,
        lost,
      )
    }
  }
}

// Where the tablature has each note of an event, adding what it found to
// `placed`.
function positionsOf(
  { start, event }: RawEvent,
  fretted: FrettedNote[],
  placed: Set<FrettedNote>,
): (TabPosition | undefined)[] {
  // A tick is far shorter than any note, so this only forgives rounding.
  const here = fretted.filter((note) => Math.abs(note.start - start) < 1)
  return event.notes.map((note) => {
    const found = here.find(
      (other) => other.midi === midiNumber(note) && !placed.has(other),
    )
    if (found) placed.add(found)
    return found
  })
}

function setPositions(
  event: Event,
  positions: (TabPosition | undefined)[],
): void {
  for (const [i, note] of event.notes.entries()) {
    const position = positions[i]
    if (!position) continue
    note.string = position.string
    note.fret = position.fret
  }
}
