// The ornaments over a note of a MusicXML file: a trill, with its wavy line
// and the accidental over it, a mordent, and a turn.

import type { Alter, Event, OrnamentKind } from '../model.ts'
import type { MeasureReader } from './rawPart.ts'
import { elementName } from './report.ts'
import type { XmlElement } from './xml.ts'

const KINDS: Record<string, OrnamentKind> = {
  'trill-mark': 'trill',
  mordent: 'mordent',
  'inverted-mordent': 'invertedMordent',
  turn: 'turn',
  'inverted-turn': 'invertedTurn',
}

const ALTERS: Record<string, Alter> = {
  'flat-flat': -2,
  flat: -1,
  natural: 0,
  sharp: 1,
  'double-sharp': 2,
  'sharp-sharp': 2,
}

// Whether an accidental with an ornament is for the note the model has it
// for: the note below for a mordent, and the note above for the others. A
// file that does not say on which side it is means the only side there is.
function isForItsNote(kind: OrnamentKind, mark: XmlElement): boolean {
  const side = mark.attributes['placement']
  if (kind === 'turn' || kind === 'invertedTurn') return side !== 'below'
  return true
}

// Reads the `ornaments` of a note onto its event. The notes of a chord may
// each say the same ornament again.
export function readOrnaments(
  reader: MeasureReader,
  ornaments: XmlElement,
  event: Event,
): void {
  const { reporter } = reader.part
  const lines = ornaments.children
    .filter(({ name }) => name === 'wavy-line')
    .map(({ attributes }) => attributes['type'])
  for (const mark of ornaments.children) {
    const kind = KINDS[mark.name]
    if (kind) {
      if (event.ornament && event.ornament.kind !== kind) {
        reporter.dropped('Second ornaments on one note', reader.index)
      } else {
        event.ornament = { ...event.ornament, kind }
      }
    } else if (mark.name === 'accidental-mark') {
      const alter = ALTERS[mark.text.trim()]
      const over = event.ornament
      if (!over || alter === undefined || !isForItsNote(over.kind, mark)) {
        reporter.dropped(
          'Accidentals under a turn, and others an ornament cannot hold',
          reader.index,
        )
      } else {
        over.alter = alter
      }
    } else if (mark.name !== 'wavy-line') {
      reporter.dropped(elementName(mark.name), reader.index)
    }
  }
  if (!lines.includes('start')) return
  if (event.ornament?.kind !== 'trill') {
    reporter.dropped('Wavy lines with no trill', reader.index)
    return
  }
  event.ornament.line = true
  // The model's line lasts as long as the trill's own note.
  if (!lines.includes('stop')) {
    reporter.changed(
      'Wavy lines over several notes, now over the trill’s note',
      reader.index,
    )
  }
}
