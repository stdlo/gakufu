// Reads what stands between the notes of a measure: dynamics, hairpins,
// the pedal, tempo, jumps, and chord symbols, and the text and lines the
// model has no place for.

import {
  DYNAMICS,
  type Jump,
  type MeasureMeta,
  type NoteValue,
} from '../model.ts'
import { transposeChordSymbol } from '../pitch.ts'
import { readTempoWords } from '../tempoWords.ts'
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

// What the words of a direction say about a jump, if anything.
function jumpWords(words: string): Partial<MeasureMeta> | undefined {
  const said = words.toLowerCase().replaceAll(/[^a-z]/g, '')
  if (said === 'fine') return { fine: true }
  if (said === 'tocoda') return { toCoda: true }
  const jump = JUMPS_BY_WORDS[said]
  return jump ? { jump } : undefined
}

const HAIRPIN_WORDS = /^(cresc|dim|decresc)/i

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
  const words = marks
    .filter(({ name }) => name === 'words')
    .map(({ text }) => text.trim())
    .filter((text) => text !== '')
    .join(' ')
    .replaceAll(/\s+/g, ' ')
  if (sound) readSound(reader, sound, place.tick, written?.beat, words)
  const hasSoundTempo = sound?.attributes['tempo'] !== undefined
  const jump = jumpWords(words)
  if (jump && !sound) Object.assign(reader.raw.meta, jump)
  const isJump = jump !== undefined || (sound && saysJump(sound))
  const hasTempo = metronome !== undefined || hasSoundTempo
  const isTempo =
    !isJump && words !== '' && (hasTempo || readTempoWords(words) !== undefined)
  if (isTempo) {
    reader.tempoWords.push({ tick: place.tick, words, hasNumber: !!written })
  }
  const dashes = marks.find(({ name }) => name === 'dashes')
  const isHairpin = HAIRPIN_WORDS.test(words) && !isTempo && !isJump
  for (const mark of marks) {
    if (mark.name === 'dynamics') {
      readDynamics(reader, mark, place)
    } else if (mark.name === 'metronome') {
      // The tempo in `sound` is the same one, already in quarter notes.
      // A mark with no number leaves its words to say the tempo.
      if (!hasSoundTempo && written) {
        reader.tempos.push({ tick: place.tick, ...written })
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
    } else if (mark.name === 'dashes') {
      readDashes(reader, mark, place, isHairpin ? words : undefined)
    } else if (mark.name === 'words') {
      if (isTempo || isJump) continue
      if (isHairpin && dashes?.attributes['type'] === 'start') continue
      reporter.dropped(
        isHairpin
          ? 'The words cresc. and dim. with no line to say how far they go'
          : elementName(mark.name),
        reader.index,
      )
    } else if (mark.name === 'segno' || mark.name === 'coda') {
      // The sign alone says where a jump goes when no `sound` does.
      if (!sound || !saysJump(sound)) reader.raw.meta[mark.name] = true
    } else if (!['stop', 'continue'].includes(mark.attributes['type'] ?? '')) {
      reporter.dropped(elementName(mark.name), reader.index)
    }
  }
}

const JUMP_SOUNDS = ['dacapo', 'dalsegno', 'tocoda', 'fine', 'segno', 'coda']

function saysJump(sound: XmlElement): boolean {
  return JUMP_SOUNDS.some((name) => sound.attributes[name] !== undefined)
}

// What a `sound` says to a player: a tempo, and the jumps. Whether a jump
// back stops at Fine or goes on to the coda is in the words printed with
// it.
export function readSound(
  reader: MeasureReader,
  sound: XmlElement,
  tick: number,
  beat?: NoteValue,
  words = '',
): void {
  const value = toNumber(sound.attributes['tempo'])
  if (value !== undefined && value > 0) {
    reader.tempos.push({ tick, value, ...(beat && { beat }) })
  }
  const { meta } = reader.raw
  const says = (name: string) => sound.attributes[name] !== undefined
  if (says('segno')) meta.segno = true
  if (says('coda')) meta.coda = true
  if (says('tocoda')) meta.toCoda = true
  if (says('fine')) meta.fine = true
  if (!says('dacapo') && !says('dalsegno')) return
  const isToFine = /fine/i.test(words)
  const isToCoda = /coda/i.test(words)
  if (says('dacapo')) {
    meta.jump = isToFine ? 'dcAlFine' : isToCoda ? 'dcAlCoda' : 'dc'
  } else {
    meta.jump = isToFine ? 'dsAlFine' : isToCoda ? 'dsAlCoda' : 'ds'
  }
}

// The sustain pedal's line: where it starts, where it stops, and where the
// foot lifts and retakes. A file's "Ped." and star are the same pedal, and
// are read as the line.
function readPedal(reader: MeasureReader, pedal: XmlElement, place: Place) {
  const { reporter, instrument } = reader.part
  const type = pedal.attributes['type']
  if (type === 'continue') return
  if (instrument !== 'piano') {
    // One mark is counted once, where it starts.
    if (type !== 'stop' && type !== 'discontinue') {
      reporter.dropped('Pedal marks on a part that is no piano’s', reader.index)
    }
  } else if (type === 'start' || type === 'stop' || type === 'change') {
    reader.raw.runs.push({ ...place, run: 'pedal', number: '1', type })
  } else if (type === 'resume' || type === 'discontinue') {
    // A line drawn without its hook: the pedal is down under it all the
    // same.
    const drawn = type === 'resume' ? 'start' : 'stop'
    reader.raw.runs.push({ ...place, run: 'pedal', number: '1', type: drawn })
  } else {
    reporter.dropped('Pedal marks other than the sustain pedal’s', reader.index)
  }
}

function readWedge(reader: MeasureReader, wedge: XmlElement, place: Place) {
  const type = wedge.attributes['type']
  const number = wedge.attributes['number'] ?? '1'
  if (type === 'crescendo' || type === 'diminuendo') {
    const start = { run: 'hairpin', type: 'start', hairpin: type } as const
    reader.raw.runs.push({ ...place, ...start, number })
  } else if (type === 'stop') {
    reader.raw.runs.push({ ...place, run: 'hairpin', type, number })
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
    reader.raw.runs.push({ ...place, run: 'hairpin', type, number })
  } else if (type === 'start' && words !== undefined) {
    const hairpin = /^cresc/i.test(words) ? 'crescendo' : 'diminuendo'
    const start = { run: 'hairpin', type, hairpin } as const
    reader.raw.runs.push({ ...place, ...start, number })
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
