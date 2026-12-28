// Reads one `note` element into the measure being read.

import {
  fingersOf,
  PLUCKING_FINGERS,
  type Articulation,
  type Duration,
  type Event,
  type Note,
  type Pitch,
  type Tuplet,
} from '../model.ts'
import { sortLowToHigh } from '../edit.ts'
import { midiNumber, transposePitch } from '../pitch.ts'
import { durationTicks, isSupportedTuplet, splitSpan } from '../ticks.ts'
import { checkMeasureLength } from './limits.ts'
import { readDynamics } from './readDirection.ts'
import {
  moveTo,
  staffIndex,
  type MeasureReader,
  type RawEvent,
} from './rawPart.ts'
import {
  hasChild,
  readBase,
  readDots,
  readPitch,
  valueLasting,
  wholeAlter,
} from './readValues.ts'
import { elementName } from './report.ts'
import {
  child,
  childNumber,
  childrenNamed,
  childText,
  toNumber,
  type XmlElement,
} from './xml.ts'

const ARTICULATIONS: Record<string, Articulation[]> = {
  staccato: ['staccato'],
  accent: ['accent'],
  tenuto: ['tenuto'],
  'strong-accent': ['marcato'],
  'detached-legato': ['tenuto', 'staccato'],
}

export function readNote(reader: MeasureReader, note: XmlElement): void {
  const { reporter } = reader.part
  if (hasChild(note, 'grace')) {
    reporter.dropped('Grace notes', reader.index)
    trackSlurs(reader, note, undefined)
    return
  }
  const { ticks, durations } = readLength(reader, note)
  if (!hasChild(note, 'chord')) {
    reader.lastStart = reader.position
    moveTo(reader, reader.position + ticks)
  }
  const raw = placeNote(reader, note, ticks, durations)
  trackSlurs(reader, note, raw)
  if (!raw) return
  readNotations(reader, note, raw)
  readLyrics(reader, note, raw.event)
}

// How long a note takes in the file, and the note values that write it.
function readLength(
  reader: MeasureReader,
  note: XmlElement,
): { ticks: number; durations: Duration[] } {
  const { ticksPerDivision } = reader.part
  const divisions = childNumber(note, 'duration')
  const given =
    divisions === undefined ? undefined : divisions * ticksPerDivision
  const written = readWritten(reader, note)
  // A length is counted in whole divisions, so one that is off by less than
  // a division is only rounded.
  const isOff =
    written !== undefined &&
    given !== undefined &&
    Math.abs(given - durationTicks(written)) >= ticksPerDivision
  const rest = child(note, 'rest')
  // A whole rest stands for an empty measure of any length.
  const fillsMeasure =
    rest?.attributes['measure'] === 'yes' ||
    (rest !== undefined && isOff && written.base === 'whole')
  if (written && !fillsMeasure) {
    if (isOff) {
      reader.part.reporter.changed(
        'Notes whose value and length disagree, now as long as their value',
        reader.index,
      )
    }
    return { ticks: given ?? durationTicks(written), durations: [written] }
  }
  return {
    ticks: given ?? 0,
    durations: fillLength(reader, note, given ?? 0, fillsMeasure),
  }
}

// The value a note is written with, or undefined when it is one the model
// has no place for.
function readWritten(
  { part, index }: MeasureReader,
  note: XmlElement,
): Duration | undefined {
  const base = readBase(childText(note, 'type'))
  const dots = readDots(childrenNamed(note, 'dot').length)
  if (!base || dots === undefined) return undefined
  const plain: Duration = { base, dots }
  const tuplet = readTuplet(note)
  if (!tuplet) return plain
  if (isSupportedTuplet(tuplet)) return { ...plain, tuplet }
  const { actual, normal } = tuplet
  const same = valueLasting((durationTicks(plain) * normal) / actual)
  part.reporter.changed(
    `Notes in ${actual}:${normal} tuplets, now plain notes` +
      (same ? ' of the same length' : ''),
    index,
  )
  return same ?? plain
}

// The note values that fill a length no single written value gives.
function fillLength(
  reader: MeasureReader,
  note: XmlElement,
  given: number,
  fillsMeasure: boolean,
): Duration[] {
  const { reporter } = reader.part
  const typeName = childText(note, 'type')
  if (typeName && !fillsMeasure) {
    reporter.changed(
      'Note values longer than a whole, shorter than a 64th, or with ' +
        'three dots, now written another way',
      reader.index,
    )
  }
  const length = Math.round(given)
  checkMeasureLength(length, reader.index)
  reader.part.length.add(length)
  const single = hasChild(note, 'rest') ? undefined : valueLasting(length)
  const durations = single
    ? [single]
    : splitSpan(Math.round(reader.position), length).durations
  if (durations.length === 0) {
    durations.push({ base: '64th', dots: 0 })
    if (!typeName) {
      reporter.changed(
        'Notes and rests with no length, or too short to write, now 64ths',
        reader.index,
      )
    }
  }
  return durations
}

function readTuplet(note: XmlElement): Tuplet | undefined {
  const modification = child(note, 'time-modification')
  const actual = childNumber(modification, 'actual-notes')
  const normal = childNumber(modification, 'normal-notes')
  if (actual === undefined || normal === undefined || actual === normal) {
    return undefined
  }
  return { actual, normal }
}

// Adds a note or rest to its staff: a new event, or one more note of the
// chord it belongs to. Returns the event it is in, or undefined when it
// was dropped.
function placeNote(
  reader: MeasureReader,
  element: XmlElement,
  ticks: number,
  durations: Duration[],
): RawEvent | undefined {
  const { reporter } = reader.part
  const staffNumber = childNumber(element, 'staff')
  const staff = staffIndex(reader.part, staffNumber)
  const events = staff === undefined ? undefined : reader.raw.staves[staff]
  if (!events) {
    if (reader.part.tabStaffNumbers.includes(staffNumber ?? 1)) {
      readFrettedNote(reader, element)
    }
    return undefined
  }
  if (hasChild(element, 'cue')) {
    reporter.dropped('Cue notes', reader.index)
    return undefined
  }
  const notes: Note[] = []
  if (!hasChild(element, 'rest')) {
    const note = readPitchedNote(reader, element)
    if (!note) {
      reporter.dropped('Notes with no pitch, such as drums', reader.index)
      return undefined
    }
    notes.push(note)
  }
  const voice = childText(element, 'voice') ?? '1'
  const start = reader.lastStart
  const previous = events.findLast((raw) => raw.voice === voice)
  if (previous && hasChild(element, 'chord') && previous.start === start) {
    addToChord(reader, previous.event, notes)
    return previous
  }
  // A tick is far shorter than any note, so this only forgives rounding.
  if (previous && start < previous.end - 1) {
    reporter.dropped('Notes over others in the same voice', reader.index)
    return undefined
  }
  const [duration] = durations
  if (!duration) return undefined
  const raw = {
    voice,
    start,
    end: start + ticks,
    event: { duration, notes },
    durations,
  }
  events.push(raw)
  return raw
}

function readFrettedNote(reader: MeasureReader, element: XmlElement): void {
  const pitch = readSoundingPitch(reader, element)
  const { string, fret } = readNeckPosition(element)
  if (!pitch || string === undefined || fret === undefined) return
  reader.raw.fretted.push({
    start: reader.lastStart,
    midi: midiNumber(pitch),
    string,
    fret,
  })
}

function addToChord(reader: MeasureReader, event: Event, notes: Note[]): void {
  for (const note of notes) {
    const isDouble = event.notes.some(
      (other) =>
        midiNumber(other) === midiNumber(note) && other.step === note.step,
    )
    if (isDouble) {
      reader.part.reporter.dropped(
        'Notes that double another in their chord',
        reader.index,
      )
    } else {
      event.notes.push(note)
    }
  }
  sortLowToHigh(event.notes)
}

function readPitchedNote(
  reader: MeasureReader,
  element: XmlElement,
): Note | undefined {
  const { reporter, instrument } = reader.part
  const pitch = readSoundingPitch(reader, element)
  if (!pitch) return undefined
  const alter = childNumber(child(element, 'pitch'), 'alter') ?? 0
  if (alter !== wholeAlter(alter)) {
    reporter.changed(
      'Quarter tones and triple accidentals, now the nearest note',
      reader.index,
    )
  }
  const note: Note = pitch
  const notations = childrenNamed(element, 'notations')
  const ties = [
    ...childrenNamed(element, 'tie'),
    ...notations.flatMap((notation) => childrenNamed(notation, 'tied')),
  ]
  if (ties.some((tie) => tie.attributes['type'] === 'start')) {
    note.tieToNext = true
  }
  const { string, fret } = readNeckPosition(element)
  if (instrument === 'guitar') {
    if (string !== undefined) note.string = string
    if (fret !== undefined) note.fret = fret
  } else if (string !== undefined || fret !== undefined) {
    reporter.dropped('String and fret numbers', reader.index)
  }
  readFingers(reader, element, note)
  return note
}

function technicalMarks(element: XmlElement): XmlElement[] {
  return childrenNamed(element, 'notations')
    .flatMap((notation) => childrenNamed(notation, 'technical'))
    .flatMap((technical) => technical.children)
}

// The fingers a note is played with. A note has one finger here, so one
// to change to, or to use instead, is left out. A piano's keeps the side
// the file prints it on until `assembleStaves` knows its hand's own.
function readFingers(
  { part, index }: MeasureReader,
  element: XmlElement,
  note: Note,
): void {
  const { reporter, instrument } = part
  const marks = technicalMarks(element)
  const fingers = fingersOf(instrument)
  for (const mark of marks.filter(({ name }) => name === 'fingering')) {
    const finger = fingers.find((one) => String(one) === mark.text.trim())
    const isSecond =
      note.finger !== undefined ||
      mark.attributes['substitution'] === 'yes' ||
      mark.attributes['alternate'] === 'yes'
    if (fingers.length === 0) {
      reporter.dropped(
        'Fingerings on a part that is no piano’s or guitar’s',
        index,
      )
    } else if (finger === undefined || isSecond) {
      reporter.dropped(
        'Finger changes, and fingerings that are no one finger of the hand',
        index,
      )
    } else {
      note.finger = finger
      const side = mark.attributes['placement']
      if (instrument === 'piano' && (side === 'above' || side === 'below')) {
        note.fingerSide = side
      }
    }
  }
  for (const mark of marks.filter(({ name }) => name === 'pluck')) {
    const pluck = PLUCKING_FINGERS.find((one) => one === mark.text.trim())
    if (instrument !== 'guitar') {
      reporter.dropped('Plucking fingers on a part that is no guitar’s', index)
    } else if (!pluck || note.pluck) {
      reporter.dropped(
        'Plucking fingers other than one of p, i, m, and a',
        index,
      )
    } else {
      note.pluck = pluck
    }
  }
}

// The pitch a note sounds at, or undefined when it has none that an
// instrument can play.
function readSoundingPitch(
  { part }: MeasureReader,
  element: XmlElement,
): Pitch | undefined {
  const pitchElement = child(element, 'pitch')
  const written = pitchElement && readPitch(pitchElement)
  return written && transposePitch(written, part.transposition)
}

function readNeckPosition(element: XmlElement): {
  string: number | undefined
  fret: number | undefined
} {
  const marks = technicalMarks(element)
  const last = (name: string) =>
    marks
      .filter((mark) => mark.name === name)
      .map((mark) => toNumber(mark.text))
      .findLast((number) => number !== undefined)
  return { string: last('string'), fret: last('fret') }
}

// Slurs are paired by their number, in the order of the file: a slur that
// ends on a note and one that starts there may share it. The one case out
// of order is a slur up from a lower staff, whose end is written first.
function trackSlurs(
  reader: MeasureReader,
  note: XmlElement,
  raw: RawEvent | undefined,
): void {
  const { openSlurs, slurs } = reader.part
  const { earlySlurStops } = reader
  const marks = childrenNamed(note, 'notations').flatMap((notation) =>
    childrenNamed(notation, 'slur'),
  )
  const ofType = (type: string) =>
    marks
      .filter((mark) => mark.attributes['type'] === type)
      .map((mark) => mark.attributes['number'] ?? '1')
  for (const number of ofType('stop')) {
    const open = openSlurs.get(number)
    if (open) {
      open.to = raw
      openSlurs.delete(number)
    } else {
      const slur = { from: undefined, to: raw, measure: reader.index }
      slurs.push(slur)
      earlySlurStops.set(number, slur)
    }
  }
  for (const number of ofType('start')) {
    const early = earlySlurStops.get(number)
    if (raw && early?.to && early.to.start > raw.start) {
      early.from = raw
      earlySlurStops.delete(number)
      continue
    }
    const slur = { from: raw, to: undefined, measure: reader.index }
    slurs.push(slur)
    openSlurs.set(number, slur)
  }
}

const READ_ELSEWHERE = ['tied', 'slur', 'tuplet']
// What `readPitchedNote` reads of how a note is played.
const READ_WITH_THE_NOTE = ['string', 'fret', 'fingering', 'pluck']

function readNotations(
  reader: MeasureReader,
  note: XmlElement,
  raw: RawEvent,
): void {
  const { reporter } = reader.part
  const drop = (element: XmlElement) => {
    if (element.attributes['type'] === 'stop') return
    reporter.dropped(elementName(element.name), reader.index)
  }
  for (const notation of childrenNamed(note, 'notations').flatMap(
    (notations) => notations.children,
  )) {
    if (READ_ELSEWHERE.includes(notation.name)) continue
    if (notation.name === 'articulations') {
      for (const mark of notation.children) {
        const articulations = ARTICULATIONS[mark.name]
        if (articulations) addArticulations(raw.event, articulations)
        else drop(mark)
      }
    } else if (notation.name === 'dynamics') {
      const staff = reader.raw.staves.findIndex((events) =>
        events.includes(raw),
      )
      readDynamics(reader, notation, {
        staff,
        tick: raw.start,
        voice: raw.voice,
      })
    } else if (notation.name === 'technical') {
      notation.children
        .filter((mark) => !READ_WITH_THE_NOTE.includes(mark.name))
        .forEach(drop)
    } else if (notation.name === 'fermata') {
      readFermata(reader, notation, raw.event)
    } else if (notation.name === 'ornaments') {
      notation.children.forEach(drop)
    } else {
      drop(notation)
    }
  }
}

// A fermata on a note, a chord, or a rest. It keeps the side the file
// prints it on until `assembleStaves` knows its voice's own. The model has
// the one sign, so an angled or a square one becomes it.
function readFermata(
  { part, index }: MeasureReader,
  fermata: XmlElement,
  event: Event,
): void {
  const side = fermata.attributes['type'] === 'inverted' ? 'below' : 'above'
  if (event.fermata) {
    // The notes of a chord may each say the same fermata again.
    if (event.fermataSide !== side) {
      part.reporter.dropped('Second fermatas on one note', index)
    }
    return
  }
  event.fermata = true
  event.fermataSide = side
  const shape = fermata.text.trim()
  if (shape !== '' && shape !== 'normal') {
    part.reporter.changed('Fermatas of other shapes, now plain ones', index)
  }
}

function addArticulations(event: Event, added: Articulation[]): void {
  event.articulations = [...new Set([...(event.articulations ?? []), ...added])]
}

function readLyrics(
  reader: MeasureReader,
  note: XmlElement,
  event: Event,
): void {
  const { reporter } = reader.part
  childrenNamed(note, 'lyric').forEach((lyric, index) => {
    // The line is drawn along the notes that a tie or slur joins.
    const isJoined =
      reader.part.openSlurs.size > 0 ||
      event.notes.some(({ tieToNext }) => tieToNext)
    if (hasChild(lyric, 'extend') && !isJoined) {
      reporter.dropped('Lines after a syllable held over notes', reader.index)
    }
    // Two syllables sung on one note are joined by what an elision holds.
    const text = lyric.children
      .filter((part) => part.name === 'text' || part.name === 'elision')
      .map((part) => (part.name === 'elision' ? part.text || ' ' : part.text))
      .join('')
      .trim()
    if (!text) return
    const number = toNumber(lyric.attributes['number'])
    const verse =
      number !== undefined && Number.isInteger(number) && number > 0
        ? number
        : index + 1
    const lyrics = event.lyrics ?? []
    if (lyrics.some((other) => other.verse === verse)) {
      reporter.dropped('Second syllables of a verse on one note', reader.index)
      return
    }
    const syllabic = childrenNamed(lyric, 'syllabic').at(-1)?.text.trim()
    const goesOn = syllabic === 'begin' || syllabic === 'middle'
    lyrics.push(goesOn ? { verse, text, hyphenAfter: true } : { verse, text })
    event.lyrics = lyrics.toSorted((a, b) => a.verse - b.verse)
  })
}
