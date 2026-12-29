// The arpeggio sign of a chord and the glissando from a note of a
// MusicXML file.

import type { Event } from '../model.ts'
import type { MeasureReader } from './rawPart.ts'
import type { XmlElement } from './xml.ts'

// Each note of a spread chord says the sign again. The plain sign is
// played upwards, so an arrow up says nothing more than it does.
export function readArpeggio(
  reader: MeasureReader,
  sign: XmlElement,
  event: Event,
): void {
  const direction = sign.attributes['direction']
  if (direction === 'up' && event.arpeggio === undefined) {
    reader.part.reporter.changed(
      'Arpeggio signs with an arrow up, now plain',
      reader.index,
    )
  }
  event.arpeggio = direction === 'down' ? 'down' : 'up'
}

// A `glissando` or a guitar's `slide` starts on the note it leaves, and its
// end is the note after it.
export function readGlissando(line: XmlElement, event: Event): void {
  if (line.attributes['type'] === 'stop') return
  const isWavy =
    line.name === 'glissando' && line.attributes['line-type'] === 'wavy'
  event.glissando = isWavy ? 'wavy' : 'straight'
}
