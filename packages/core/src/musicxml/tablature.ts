// The strings and frets of a tablature staff. Its notes are those of the
// staff above it, so it is not read as music of its own: only where its
// notes are played on the neck is taken from it.

import type { Event, Part } from '../model.ts'
import { midiNumber } from '../pitch.ts'
import { placesTogether, type Neck, type TabPosition } from '../neck.ts'
import type { FrettedNote, RawEvent, RawMeasure } from './rawPart.ts'
import type { Reporter } from './report.ts'

// Puts the strings and frets of the tablature on the notes of a guitar's
// staff, where they differ from those the model works out by itself.
export function applyTablature(
  part: Part,
  measures: RawMeasure[],
  reporter: Reporter,
): void {
  const { tuning = [], capo = 0 } = part
  for (const [index, { staves, fretted }] of measures.entries()) {
    const placed = new Set<FrettedNote>()
    // A tick is far shorter than any note, so this only forgives rounding.
    const together = Map.groupBy(staves[0] ?? [], ({ start }) =>
      Math.round(start),
    )
    for (const struck of together.values()) {
      const written = struck.map((raw) => ({
        event: raw.event,
        positions: positionsOf(raw, fretted, placed),
      }))
      placeAsWritten(written, { tuning, capo })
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

type Written = { event: Event; positions: (TabPosition | undefined)[] }

// Puts the places of the tablature on the notes of events struck together,
// one event after another, until those left without are worked out where the
// tablature has them.
function placeAsWritten(written: Written[], neck: Neck): void {
  for (const _ of written) {
    const usual = placesTogether(
      written.map(({ event }) => event.notes),
      neck,
    )
    const other = written.find(({ positions }, index) =>
      positions.some(
        (position, note) =>
          position &&
          (position.string !== usual[index]?.[note]?.string ||
            position.fret !== usual[index]?.[note]?.fret),
      ),
    )
    if (!other) return
    setPositions(other.event, other.positions)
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
