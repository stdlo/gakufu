// Reads what stands between the notes of a measure: dynamics, tempo, and
// chord symbols, and the text and lines the model has no place for.

import type { Dynamic, NoteValue } from '../model.ts'
import { transposeChordSymbol } from '../pitch.ts'
import { readHarmony } from './harmony.ts'
import { staffIndex, type Marking, type MeasureReader } from './rawPart.ts'
import { readMetronome } from './readValues.ts'
import { elementName } from './report.ts'
import {
  child,
  childNumber,
  childrenNamed,
  childText,
  toNumber,
  type XmlElement,
} from './xml.ts'

const DYNAMICS: Dynamic[] = ['pp', 'p', 'mp', 'mf', 'f', 'ff']
const JUMPS = ['dacapo', 'dalsegno', 'tocoda', 'fine']

type Place = Pick<Marking, 'staff' | 'tick' | 'voice'>

// Where an element that stands between notes applies, or undefined when
// its staff is dropped.
function placeOf(
  reader: MeasureReader,
  element: XmlElement,
): Place | undefined {
  const staff = staffIndex(reader.part, childNumber(element, 'staff'))
  if (staff === undefined) return undefined
  const offset = childNumber(element, 'offset') ?? 0
  const place: Place = {
    staff,
    tick: Math.max(0, reader.position + offset * reader.part.ticksPerDivision),
  }
  const voice = childText(element, 'voice')
  if (voice) place.voice = voice
  return place
}

export function readDirection(
  reader: MeasureReader,
  direction: XmlElement,
): void {
  const place = placeOf(reader, direction)
  if (!place) return
  const { reporter } = reader.part
  const sound = child(direction, 'sound')
  const marks = childrenNamed(direction, 'direction-type').flatMap(
    (type) => type.children,
  )
  const metronome = marks.find(({ name }) => name === 'metronome')
  const written = metronome && readMetronome(metronome)
  if (sound) readSound(reader, sound, place.tick, written?.beat)
  const hasSoundTempo = sound?.attributes['tempo'] !== undefined
  for (const mark of marks) {
    if (mark.name === 'dynamics') {
      readDynamics(reader, mark, place)
    } else if (mark.name === 'metronome') {
      // The tempo in `sound` is the same one, already in quarter notes.
      if (hasSoundTempo) continue
      if (written) reader.tempos.push({ tick: place.tick, ...written })
      else reporter.dropped('Metronome marks with no number', reader.index)
    } else if (!['stop', 'continue'].includes(mark.attributes['type'] ?? '')) {
      reporter.dropped(elementName(mark.name), reader.index)
    }
  }
}

export function readSound(
  reader: MeasureReader,
  sound: XmlElement,
  tick: number,
  beat?: NoteValue,
): void {
  const value = toNumber(sound.attributes['tempo'])
  if (value !== undefined && value > 0) {
    reader.tempos.push({ tick, value, ...(beat && { beat }) })
  }
  if (JUMPS.some((jump) => sound.attributes[jump] !== undefined)) {
    reader.part.reporter.dropped(
      'Jumps such as da capo, dal segno, and fine',
      reader.index,
    )
  }
}

export function readDynamics(
  reader: MeasureReader,
  dynamics: XmlElement,
  place: Place,
): void {
  for (const mark of dynamics.children) {
    const value = DYNAMICS.find((dynamic) => dynamic === mark.name)
    if (value) {
      reader.raw.markings.push({ ...place, field: 'dynamic', value })
    } else if (mark.name === 'other-dynamics') {
      reader.part.reporter.dropped(elementName(mark.name), reader.index)
    } else {
      reader.part.reporter.dropped(`Dynamic marks ${mark.name}`, reader.index)
    }
  }
}

export function readHarmonyMark(
  reader: MeasureReader,
  harmony: XmlElement,
): void {
  const place = placeOf(reader, harmony)
  if (!place) return
  const { reporter } = reader.part
  if (child(harmony, 'frame')) {
    reporter.dropped('Chord diagrams', reader.index)
  }
  const written = readHarmony(harmony)
  if (!written) {
    reporter.dropped('Harmonies with no chord symbol', reader.index)
    return
  }
  const value = transposeChordSymbol(written, reader.part.transposition)
  reader.raw.markings.push({ ...place, field: 'chordSymbol', value })
}
