// A staff's octave lines as MusicXML says them.

import type { Staff } from '../model.ts'
import { OCTAVES_ABOVE_WRITTEN, octaveLineSide } from '../octaveLines.ts'
import { element, type XmlElement } from './xml.ts'

// Where a staff's octave lines start and stop in a measure no longer than
// `length`, each said at its own time, with the time back at the start of
// the measure after them. A line that ends at a barline stops at the end of
// the measure before it, where its last note is. The file's `down` is a
// line whose notes are written lower than they sound, an 8va or a 15ma, and
// its `up` an 8vb or a 15mb: the words say which way the notes are moved on
// the page. Each line has its staff's number, since a reader tells the
// lines that are open at once apart by number alone.
export function octaveLineMarks(
  staff: Staff,
  measure: number,
  staffNumber: number,
  length: number,
): XmlElement[] {
  const marks = (staff.octaveLines ?? [])
    .flatMap(({ kind, from, to }) => {
      const octaves = OCTAVES_ABOVE_WRITTEN[kind]
      const said = {
        size: String(Math.abs(octaves) * 7 + 1),
        placement: octaveLineSide(kind),
      }
      const stop =
        to.tick === 0
          ? { measure: to.measure - 1, tick: length }
          : { measure: to.measure, tick: Math.min(to.tick, length) }
      return [
        ...(stop.measure === measure
          ? [{ ...said, tick: stop.tick, type: 'stop' }]
          : []),
        ...(from.measure === measure
          ? [{ ...said, tick: from.tick, type: octaves > 0 ? 'down' : 'up' }]
          : []),
      ]
    })
    .toSorted((a, b) => a.tick - b.tick)
  const written: XmlElement[] = []
  let position = 0
  for (const { tick, type, size, placement } of marks) {
    if (tick > position) {
      written.push(
        element('forward', {}, [element('duration', {}, tick - position)]),
      )
      position = tick
    }
    written.push(
      element('direction', { placement }, [
        element('direction-type', {}, [
          element('octave-shift', { type, size, number: String(staffNumber) }),
        ]),
        element('staff', {}, staffNumber),
      ]),
    )
  }
  if (position > 0) {
    written.push(element('backup', {}, [element('duration', {}, position)]))
  }
  return written
}
