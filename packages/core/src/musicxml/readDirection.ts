// Reads what stands between the notes of a measure: dynamics, hairpins,
// the pedal, tempo, jumps, chord symbols, rehearsal marks, and words, and the
// lines the model has no place for.

import { isLine, LONGEST_TEXT } from '../fileValues.ts'
import {
  DYNAMICS,
  type Jump,
  type MeasureMeta,
  type NoteValue,
  type OctaveLineKind,
} from '../model.ts'
import { transposeChordSymbol } from '../pitch.ts'
import { areAboutSpeed } from '../tempoWords.ts'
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

// The words of a jump as files write them, without their dots, spaces,
// and capitals.
const JUMPS_BY_WORDS: Record<string, Jump> = {
  dc: 'dc',
  dacapo: 'dc',
  dcalfine: 'dcAlFine',
  dacapoalfine: 'dcAlFine',
  dcalcoda: 'dcAlCoda',
  dacapoalcoda: 'dcAlCoda',
  ds: 'ds',
  dalsegno: 'ds',
  dsalfine: 'dsAlFine',
  dalsegnoalfine: 'dsAlFine',
  dsalcoda: 'dsAlCoda',
  dalsegnoalcoda: 'dsAlCoda',
}

// The words of a direction with its signs in their places, as in "To" and a
// coda sign. The segno printed after "D.S." says nothing more than the words.
function wordsWithSigns(marks: XmlElement[]): string {
  return marks
    .map(({ name, text }) =>
      name === 'words' ? text : name === 'coda' ? 'coda' : '',
    )
    .join(' ')
}

// What the words of a direction say about a jump, if anything.
function jumpWords(words: string): Partial<MeasureMeta> | undefined {
  const said = words.toLowerCase().replaceAll(/[^a-z]/g, '')
  if (said === 'fine') return { fine: true }
  if (said === 'tocoda') return { toCoda: true }
  const jump = JUMPS_BY_WORDS[said]
  return jump ? { jump } : undefined
}

const HAIRPIN_WORDS = /^(cresc|dim|decresc)/i

const OCTAVE_WORDS: Record<string, OctaveLineKind> = {
  '8va': '8va',
  '8vb': '8vb',
  '15ma': '15ma',
  '15mb': '15mb',
}

// Words that are a mark the model holds are read as that mark: a dynamic's
// letters, the pedal's "Ped." and star, and an octave line's "8va" up to its
// "loco". Any others are kept as the words they are, at their note.
function readWords(
  reader: MeasureReader,
  direction: XmlElement,
  words: string,
  place: Place,
): void {
  const { reporter } = reader.part
  const said = words.toLowerCase()
  const dynamic = DYNAMICS.find((one) => one === words)
  const octaveLine = OCTAVE_WORDS[said]
  if (dynamic) {
    reader.raw.markings.push({ ...place, field: 'dynamic', value: dynamic })
  } else if (/^ped\.?$/.test(said)) {
    takePedal(reader, 'start', place)
  } else if (words === '*') {
    takePedal(reader, 'stop', place)
  } else if (octaveLine || said === 'loco') {
    const line = { staff: place.staff, tick: reader.position, number: 'words' }
    reader.raw.octaveLines.push(
      octaveLine
        ? { ...line, type: 'start', kind: octaveLine, isWrittenUnder: true }
        : { ...line, type: 'stop' },
    )
  } else if (isLine(words, LONGEST_TEXT.words)) {
    const below = direction.attributes['placement'] === 'below'
    reader.raw.markings.push({ ...place, field: 'words', value: words, below })
  } else {
    reporter.dropped('Text of more than a line', reader.index)
  }
}

function readRehearsal(
  reader: MeasureReader,
  mark: XmlElement,
  place: Place,
): void {
  const { reporter } = reader.part
  const text = mark.text.trim().replaceAll(/\s+/g, ' ')
  if (!isLine(text, LONGEST_TEXT.rehearsal)) {
    reporter.dropped('Rehearsal marks of more than a few letters', reader.index)
    return
  }
  reader.raw.meta.rehearsal = text
  if (place.tick > 0) {
    reporter.changed(
      'Rehearsal marks inside a measure, now at its start',
      reader.index,
    )
  }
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
  // The words of one type are one text, written in runs where its style
  // changes, each with its own spaces.
  const words = childrenNamed(direction, 'direction-type')
    .map((type) =>
      childrenNamed(type, 'words')
        .map(({ text }) => text)
        .join(''),
    )
    .join(' ')
    .replaceAll(/\s+/g, ' ')
    .trim()
  if (sound) readSound(reader, sound, place.tick, written)
  const hasSoundTempo = sound?.attributes['tempo'] !== undefined
  const said =
    words === ''
      ? undefined
      : (jumpWords(words) ?? jumpWords(wordsWithSigns(marks)))
  if (said) reader.jumpWords.push({ tick: place.tick, said })
  const hasTempo = metronome !== undefined || hasSoundTempo
  const isAboutSpeed = areAboutSpeed(words)
  const isJump =
    said !== undefined ||
    (sound !== undefined && saysJump(sound) && !isAboutSpeed)
  const isTempo = !isJump && words !== '' && (hasTempo || isAboutSpeed)
  if (isTempo) reader.tempoWords.push({ tick: place.tick, words })
  const dashes = marks.find(({ name }) => name === 'dashes')
  const isHairpin = HAIRPIN_WORDS.test(words) && !isJump
  const isLined = isHairpin && dashes?.attributes['type'] === 'start'
  // The words of one direction are one text, read once.
  const firstWords = marks.find(({ name }) => name === 'words')
  for (const mark of marks) {
    if (mark.name === 'dynamics') {
      readDynamics(reader, mark, place)
    } else if (mark.name === 'metronome') {
      // The tempo in `sound` is the same one, already in quarter notes.
      // A mark with no number leaves its words to say the tempo.
      if (!hasSoundTempo && written) {
        reader.tempos.push({ tick: place.tick, ...written, isPrinted: true })
      } else if (!written && !isTempo) {
        reporter.dropped(
          'Metronome marks with no number or words',
          reader.index,
        )
      }
    } else if (mark.name === 'pedal') {
      readPedal(reader, mark, place)
    } else if (mark.name === 'wedge') {
      readWedge(reader, mark, place)
    } else if (mark.name === 'octave-shift') {
      readOctaveShift(reader, mark, place)
    } else if (mark.name === 'dashes') {
      readDashes(reader, mark, place, isHairpin ? words : undefined)
    } else if (mark.name === 'words') {
      if (isTempo || isJump || isLined || mark !== firstWords) continue
      if (words !== '') readWords(reader, direction, words, place)
    } else if (mark.name === 'rehearsal') {
      readRehearsal(reader, mark, place)
    } else if (mark.name === 'segno' || mark.name === 'coda') {
      if (!sound || !saysJump(sound)) {
        reader.signs.push({ tick: place.tick, name: mark.name })
      }
    } else if (!['stop', 'continue'].includes(mark.attributes['type'] ?? '')) {
      reporter.dropped(elementName(mark.name), reader.index)
    }
  }
}

const JUMP_SOUNDS = [
  'dacapo',
  'dalsegno',
  'tocoda',
  'fine',
  'segno',
  'coda',
] as const

// Whether a `sound` tells a player to jump, or names a place for it. A D.C.
// and a Fine may be said with "no", which is as if they were not.
function says(sound: XmlElement, name: (typeof JUMP_SOUNDS)[number]): boolean {
  const value = sound.attributes[name]
  if (name === 'dacapo' || name === 'fine') {
    return value !== undefined && value !== 'no'
  }
  return value !== undefined
}

function saysJump(sound: XmlElement): boolean {
  return JUMP_SOUNDS.some((name) => says(sound, name))
}

// What a `sound` says to a player: a tempo, and the jumps. Whether a jump
// back stops at Fine or goes on to the coda is in the words printed for it,
// in the same direction or in another of the measure.
export function readSound(
  reader: MeasureReader,
  sound: XmlElement,
  tick: number,
  written?: { beat: NoteValue },
): void {
  const value = toNumber(sound.attributes['tempo'])
  if (value !== undefined && value > 0) {
    reader.tempos.push({
      tick,
      value,
      ...(written && { beat: written.beat }),
      isPrinted: written !== undefined,
    })
  }
  const { meta } = reader.raw
  if (says(sound, 'segno')) meta.segno = true
  if (says(sound, 'coda')) meta.coda = true
  if (says(sound, 'tocoda')) meta.toCoda = true
  if (says(sound, 'fine')) meta.fine = true
  if (says(sound, 'dacapo')) meta.jump = 'dc'
  if (says(sound, 'dalsegno')) meta.jump = 'ds'
}

// The sustain pedal's line: where it starts, where it stops, and where the
// foot lifts and retakes. A file's "Ped." and star are the same pedal, and
// are read as the line. So is a line drawn without its hook, which resumes and
// is discontinued.
function readPedal(reader: MeasureReader, pedal: XmlElement, place: Place) {
  const type = pedal.attributes['type']
  if (type === 'continue') return
  if (type === 'stop' || type === 'discontinue') {
    takePedal(reader, 'stop', place)
  } else if (type === 'start' || type === 'change' || type === 'resume') {
    // One that starts while the pedal is down is a retake, as a `change` is.
    takePedal(reader, 'start', place)
  } else if (reader.part.instrument === 'piano') {
    reader.part.reporter.dropped(
      'Pedal marks other than the sustain pedal’s',
      reader.index,
    )
  }
}

// Only a piano's part has the pedal. One mark of another part is counted
// once, where it starts.
function takePedal(
  reader: MeasureReader,
  type: 'start' | 'stop',
  place: Place,
): void {
  if (reader.part.instrument === 'piano') {
    reader.raw.pedals.push({ ...place, type })
  } else if (type === 'start') {
    reader.part.reporter.dropped(
      'Pedal marks on a part that is no piano’s',
      reader.index,
    )
  }
}

// The file's `down` and `up` say which way the notes are moved on the page
// from where they sound, and not where the line is: `down` is an 8va, whose
// notes are written lower than they sound, and `up` an 8vb.
const OCTAVE_SHIFTS: Record<string, OctaveLineKind> = {
  'down 8': '8va',
  'up 8': '8vb',
  'down 15': '15ma',
  'up 15': '15mb',
}

// An octave line: where it starts and where it stops. The file's pitches
// are the sounding ones, as the model's are, so the notes are read the
// same with or without it. `continue` only says that the line goes on over
// a line break of the file's own layout. An offset says where the line is
// drawn and not which notes it moves, which are those that follow it in the
// file, so the line starts and stops where it stands among the notes.
function readOctaveShift(
  reader: MeasureReader,
  shift: XmlElement,
  { staff }: Place,
) {
  const type = shift.attributes['type']
  const number = shift.attributes['number'] ?? '1'
  const place = { staff, tick: reader.position, number }
  if (type === 'stop') {
    reader.raw.octaveLines.push({ ...place, type })
  } else if (type === 'up' || type === 'down') {
    const kind = OCTAVE_SHIFTS[`${type} ${shift.attributes['size'] ?? '8'}`]
    if (kind) {
      reader.raw.octaveLines.push({ ...place, type: 'start', kind })
    } else {
      reader.part.reporter.dropped(
        'Octave lines of three octaves (the notes keep their pitch)',
        reader.index,
      )
    }
  }
}

function readWedge(reader: MeasureReader, wedge: XmlElement, place: Place) {
  const type = wedge.attributes['type']
  const number = wedge.attributes['number'] ?? '1'
  if (type === 'crescendo' || type === 'diminuendo') {
    const start = { type: 'start', hairpin: type } as const
    reader.raw.hairpins.push({ ...place, ...start, number })
  } else if (type === 'stop') {
    reader.raw.hairpins.push({ ...place, type, number })
  }
}

// A dashed line after "cresc." or "dim." says how far the change goes, so
// the two are read as a hairpin of that length. A dashed line after other
// words is dropped with them.
function readDashes(
  reader: MeasureReader,
  dashes: XmlElement,
  place: Place,
  words: string | undefined,
): void {
  const type = dashes.attributes['type']
  const number = `dashes ${dashes.attributes['number'] ?? '1'}`
  if (type === 'stop') {
    reader.raw.hairpins.push({ ...place, type, number })
  } else if (type === 'start' && words !== undefined) {
    const hairpin = /^cresc/i.test(words) ? 'crescendo' : 'diminuendo'
    reader.raw.hairpins.push({ ...place, type, hairpin, number })
    reader.part.reporter.changed(
      'The words cresc. and dim. with a line, now hairpins',
      reader.index,
    )
  } else if (type === 'start') {
    reader.part.reporter.dropped(elementName(dashes.name), reader.index)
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
