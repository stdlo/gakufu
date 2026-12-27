// Writes a part of a MuseScore file as a MusicXML part and its entry in the
// list of parts.

import type { Reporter } from '../musicxml/report.ts'
import {
  child,
  childrenNamed,
  childText,
  element,
  type XmlElement,
} from '../musicxml/xml.ts'
import { pitchFromMidi } from '../pitch.ts'
import { TICKS_PER_QUARTER } from '../ticks.ts'
import {
  startingTransposition,
  writtenFifths,
  type MuseScorePart,
  type PartStaff,
} from './part.ts'
import type { Point } from './timeline.ts'
import { writeClef, writeKey } from './values.ts'
import { writeMeasure } from './writeMeasure.ts'

export function writePart(
  part: MuseScorePart,
  id: string,
  measureCount: number,
  reporter: Reporter,
): XmlElement {
  const measures = Array.from({ length: measureCount }, (_, index) =>
    writeMeasure(part, index, reporter),
  )
  measures[0]?.children.unshift(writeStart(part))
  return element('part', { id }, measures)
}

export function writeDescription(part: MuseScorePart, id: string): XmlElement {
  const { instrument, name } = part
  const programs = childrenNamed(instrument, 'Channel').flatMap((channel) =>
    childrenNamed(channel, 'program'),
  )
  return element('score-part', { id }, [
    element('part-name', {}, name),
    element('score-instrument', {}, [
      element('instrument-name', {}, childText(instrument, 'trackName') ?? ''),
      element(
        'instrument-sound',
        {},
        childText(instrument, 'instrumentId') ?? '',
      ),
    ]),
    // MuseScore counts programs from 0, and MusicXML from 1. A part's other
    // channels are for other ways of playing it.
    ...programs
      .slice(0, 1)
      .map((program) =>
        element('midi-instrument', {}, [
          element(
            'midi-program',
            {},
            Number(program.attributes['value'] ?? 0) + 1,
          ),
        ]),
      ),
  ])
}

const START: Point = { measure: 0, tick: 0 }

// What holds from the start of the part, with the clefs the file leaves
// unsaid, and the key: one shown without sharps or flats is left out, and
// on a transposing instrument that is not C major.
function writeStart(part: MuseScorePart): XmlElement {
  const { diatonic, chromatic } = startingTransposition(part)
  return element('attributes', {}, [
    element('divisions', {}, TICKS_PER_QUARTER),
    element('staves', {}, part.staves.length),
    ...part.staves
      .filter((staff) => !startsWith(staff, 'Clef'))
      .map((staff) =>
        writeClef(staff.isTablature ? 'TAB' : staff.clef, staff.number),
      ),
    ...writeTunings(part),
    ...(startsWith(part.staves[0], 'KeySig')
      ? []
      : [writeKey(undefined, writtenFifths(part, undefined, START))]),
    ...(chromatic === 0
      ? []
      : [
          element('transpose', {}, [
            element('diatonic', {}, diatonic),
            element('chromatic', {}, chromatic),
          ]),
        ]),
  ])
}

function startsWith(staff: PartStaff | undefined, name: string): boolean {
  return (staff?.measures[0]?.voices ?? [])
    .flat()
    .some((placed) => placed.element.name === name && placed.tick === 0)
}

// The open strings, lowest first. MuseScore has them for every stringed
// instrument, but only a guitar's go into the model.
function writeTunings({ instrument, staves }: MuseScorePart): XmlElement[] {
  const isGuitar = childText(instrument, 'instrumentId')?.includes('guitar')
  const stringData = child(instrument, 'StringData')
  const strings = stringData ? childrenNamed(stringData, 'string') : []
  if (strings.length === 0) return []
  return staves
    .filter(({ isTablature }) => isTablature || isGuitar)
    .map(({ number }) =>
      element(
        'staff-details',
        { number: String(number) },
        strings.map((string, index) => {
          const pitch = pitchFromMidi(Number(string.text), {
            fifths: 0,
            mode: 'major',
          })
          return element('staff-tuning', { line: String(index + 1) }, [
            element('tuning-step', {}, pitch.step),
            element('tuning-alter', {}, pitch.alter),
            element('tuning-octave', {}, pitch.octave),
          ])
        }),
      ),
    )
}
