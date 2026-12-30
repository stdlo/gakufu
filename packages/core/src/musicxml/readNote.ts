// Reads one `note` element into the measure being read.

import type {
  Break,
  Articulation,
  Duration,
  Event,
  Note,
  Pitch,
  Tuplet,
} from '../model.ts'
import { sortLowToHigh } from '../edit.ts'
import { lyricsWithin } from '../file.ts'
import { MOST_VERSES } from '../fileValues.ts'
import { isSameNote, midiNumber, transposePitch } from '../pitch.ts'
import { durationTicks, isSupportedTuplet, splitSpan } from '../ticks.ts'
import { checkMeasureLength } from './limits.ts'
import { readDynamics } from './readDirection.ts'
import {
  graceOf,
  keepGraceNote,
  takeGrace,
  voiceOf,
  type WaitingGrace,
} from './readGrace.ts'
import {
  readBend,
  readFermata,
  readFingers,
  readNeckPosition,
  READ_WITH_THE_NOTE,
} from './readPlaying.ts'
import { isInParentheses, readHead } from './readHead.ts'
import { readLegato, readSlideOfItsOwn } from './readLegato.ts'
import { readOrnaments } from './readOrnaments.ts'
import { isSlashedThere, reportSyllables, slashOf } from './readSlash.ts'
import { readArpeggio, readGlissando } from './readSpread.ts'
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
import { elementName, LETTERS_PAST_LONGEST } from './report.ts'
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
  staccatissimo: ['staccatissimo'],
  'detached-legato': ['tenuto', 'staccato'],
}

export function readNote(reader: MeasureReader, note: XmlElement): void {
  if (hasChild(note, 'grace')) {
    readGraceNote(reader, note)
    return
  }
  const { ticks, durations } = readLength(reader, note)
  const isInChord = hasChild(note, 'chord')
  if (!isInChord) {
    reader.lastStart = reader.position
    moveTo(reader, reader.position + ticks)
  }
  const placed = placeNote(reader, note, ticks, durations)
  const raw = placed?.raw
  // A tablature staff's slurs are those of the staff above it said again.
  if (isOnTablature(reader, note)) return
  // The small notes before a chord are read ahead of its first note.
  const grace = isInChord ? undefined : takeGrace(reader, voiceOf(note))
  const isSlurred = trackSlurs(reader, note, raw, grace?.slurStarts)
  if (grace) placeGrace(reader, grace, raw, isSlurred)
  if (!raw) return
  readNotations(reader, note, raw, placed.note)
  readLyrics(reader, note, raw)
}

// A small note of a staff that is kept waits for its note. One on a
// tablature staff says again what the staff above it has.
function readGraceNote(reader: MeasureReader, note: XmlElement): void {
  const staff = staffIndex(reader.part, childNumber(note, 'staff'))
  if (staff === undefined) return
  const pitch = hasChild(note, 'rest')
    ? undefined
    : readSoundingPitch(reader, note)
  const waiting = keepGraceNote(reader, note, pitch)
  const { openSlurs } = reader.part
  for (const number of slurNumbers(note, 'stop')) {
    const open = openSlurs.get(number)
    if (open && waiting) waiting.slurStops.push(open)
    openSlurs.delete(number)
  }
  waiting?.slurStarts.push(...slurNumbers(note, 'start'))
}

// Puts the small notes that waited on the note they lead to. A slur that
// ended on one of them ends on that note.
function placeGrace(
  reader: MeasureReader,
  grace: WaitingGrace,
  raw: RawEvent | undefined,
  isSlurred: boolean,
): void {
  if (!raw || raw.event.notes.length === 0) {
    reader.part.reporter.dropped(
      'Grace notes before a rest, or before a note that was left out',
      reader.index,
      grace.pitches.length,
    )
    return
  }
  raw.event.grace = graceOf(grace, isSlurred)
  for (const slur of grace.slurStops) slur.to = raw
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
        'Notes whose length disagreed with their value: value kept',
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
  reader: MeasureReader,
  note: XmlElement,
): Duration | undefined {
  const { part, index } = reader
  const base = readBase(childText(note, 'type'))
  const dots = readDots(childrenNamed(note, 'dot').length)
  if (!base || dots === undefined) return undefined
  const tuplet = readTuplet(note)
  // Only the first note of a chord has to say the tremolo it is in.
  if (!hasChild(note, 'chord')) {
    reader.chordIsInTremolo = isInTremoloPair(note)
  }
  if (reader.chordIsInTremolo) {
    // The two notes of a tremolo between them are each written with the
    // length of both, which some files halve again as a tuplet of two.
    const each = valueLasting(durationTicks({ base, dots }) / 2)
    if (each && (!tuplet || tuplet.actual === 2 * tuplet.normal)) return each
  }
  const plain: Duration = { base, dots }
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
      'Values past a whole or a 64th, or with three dots, rewritten',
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

function isInTremoloPair(note: XmlElement): boolean {
  return childrenNamed(note, 'notations')
    .flatMap((notations) => childrenNamed(notations, 'ornaments'))
    .flatMap((ornaments) => childrenNamed(ornaments, 'tremolo'))
    .some(({ attributes }) =>
      ['start', 'stop'].includes(attributes['type'] ?? ''),
    )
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

function isOnTablature({ part }: MeasureReader, note: XmlElement): boolean {
  return part.tabStaffNumbers.includes(childNumber(note, 'staff') ?? 1)
}

// Adds a note, a rest, or a slash to its staff: a new event, or one more note
// of the chord it belongs to. Returns the event it is in and, for a note, the
// note as it is there, or undefined when it was dropped.
function placeNote(
  reader: MeasureReader,
  element: XmlElement,
  ticks: number,
  durations: Duration[],
): { raw: RawEvent; note: Note | undefined } | undefined {
  const { reporter } = reader.part
  const staffNumber = childNumber(element, 'staff')
  const staff = staffIndex(reader.part, staffNumber)
  const events = staff === undefined ? undefined : reader.raw.staves[staff]
  if (staff === undefined || !events) {
    if (isOnTablature(reader, element)) readFrettedNote(reader, element)
    return undefined
  }
  if (hasChild(element, 'cue')) {
    reporter.dropped('Cue notes', reader.index)
    return undefined
  }
  const voice = voiceOf(element)
  const start = reader.lastStart
  const previous = events.findLast((raw) => raw.voice === voice)
  const isInChord =
    previous !== undefined &&
    hasChild(element, 'chord') &&
    previous.start === start
  // One slash stands for all the notes of its chord.
  if (isInChord && previous.event.slash) {
    return { raw: previous, note: undefined }
  }
  const slash = slashOf(reader, staff, element)
  if (slash === 'beat' && isSlashedThere(events, voice, start)) {
    const sung = childrenNamed(element, 'lyric').filter((lyric) =>
      childText(lyric, 'text'),
    )
    reportSyllables(reporter, reader.index, sung.length)
    return undefined
  }
  const note =
    slash || hasChild(element, 'rest')
      ? undefined
      : readPitchedNote(reader, element)
  if (!note && !slash && !hasChild(element, 'rest')) {
    reporter.dropped('Notes with no pitch, such as drums', reader.index)
    return undefined
  }
  if (isInChord) {
    const added = note && addToChord(reader, element, previous, note)
    return { raw: previous, note: added }
  }
  // A tick is far shorter than any note, so this only forgives rounding.
  if (previous && start < previous.end - 1) {
    reporter.dropped('Notes over others in the same voice', reader.index)
    return undefined
  }
  const [duration] = durations
  if (!duration) return undefined
  const raw: RawEvent = {
    voice,
    start,
    end: start + ticks,
    event: {
      duration,
      notes: note ? [note] : [],
      ...(slash && { slash }),
      ...(slash === 'rhythm' && startsTie(element) && { slashTied: true }),
    },
    durations,
    isHidden: !note && !slash && element.attributes['print-object'] === 'no',
    stem: readStem(element),
    headSizes: new Map(),
    beam: readBeam(element),
  }
  if (note) readHead(reader, element, raw, note)
  events.push(raw)
  return { raw, note }
}

function readStem(note: XmlElement): RawEvent['stem'] {
  const stem = childText(note, 'stem')
  return stem === 'up' || stem === 'down' || stem === 'none' ? stem : undefined
}

// The first beam is the one that every note of a group is under.
function readBeam(note: XmlElement): RawEvent['beam'] {
  const beam = childrenNamed(note, 'beam')
    .find(({ attributes }) => (attributes['number'] ?? '1') === '1')
    ?.text.trim()
  return beam === 'begin' || beam === 'continue' || beam === 'end'
    ? beam
    : undefined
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

// Gives back the note that the chord has: one that doubles another is that one.
function addToChord(
  reader: MeasureReader,
  element: XmlElement,
  raw: RawEvent,
  note: Note,
): Note {
  const { notes } = raw.event
  const same = notes.find((other) => isSameNote(other, note))
  if (same) {
    reader.part.reporter.dropped(
      'Notes that double another in their chord',
      reader.index,
    )
    return same
  }
  notes.push(note)
  readHead(reader, element, raw, note)
  sortLowToHigh(notes)
  return note
}

// The ties a note is written with, once as they sound and once as they are
// printed.
function tiesOf(element: XmlElement): XmlElement[] {
  return [
    ...childrenNamed(element, 'tie'),
    ...childrenNamed(element, 'notations').flatMap((notations) =>
      childrenNamed(notations, 'tied'),
    ),
  ]
}

function startsTie(element: XmlElement): boolean {
  return tiesOf(element).some((tie) => tie.attributes['type'] === 'start')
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
  if (startsTie(element)) note.tieToNext = true
  if (isInParentheses(element)) {
    note.inParentheses = true
    const isTiedFrom = tiesOf(element).some(
      (tie) => tie.attributes['type'] === 'stop',
    )
    if (instrument === 'piano' && !isTiedFrom) {
      reporter.changed('Notes in parentheses, now silent', reader.index)
    }
  }
  const { string, fret } = readNeckPosition(element)
  if (instrument === 'guitar') {
    if (string !== undefined) note.string = string
    if (fret !== undefined) note.fret = fret
  } else if (
    fret !== undefined ||
    (string !== undefined && instrument !== 'piano')
  ) {
    reporter.dropped('String and fret numbers', reader.index)
  }
  readFingers(reader, element, note)
  readBend(reader, element, note)
  return note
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

// The numbers of the slurs that start or stop on a note.
function slurNumbers(note: XmlElement, type: 'start' | 'stop'): string[] {
  return childrenNamed(note, 'notations')
    .flatMap((notation) => childrenNamed(notation, 'slur'))
    .filter((mark) => mark.attributes['type'] === type)
    .map((mark) => mark.attributes['number'] ?? '1')
}

// Slurs are paired by their number, in the order of the file: a slur that
// ends on a note and one that starts there may share it. The one case out
// of order is a slur up from a lower staff, whose end is written first.
// `fromGrace` are the slurs that started on the small notes before the note.
// One that stops on the note is the small notes' own, and the answer says
// whether there was one. Any other goes on from the note.
function trackSlurs(
  reader: MeasureReader,
  note: XmlElement,
  raw: RawEvent | undefined,
  fromGrace: string[] = [],
): boolean {
  const { openSlurs, slurs } = reader.part
  const { earlySlurStops } = reader
  const stops = slurNumbers(note, 'stop')
  const starts = slurNumbers(note, 'start')
  let isSlurredFromGrace = false
  for (const number of fromGrace) {
    const stop = stops.indexOf(number)
    if (stop < 0) {
      starts.push(number)
    } else {
      stops.splice(stop, 1)
      isSlurredFromGrace = true
    }
  }
  for (const number of stops) {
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
  for (const number of starts) {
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
  return isSlurredFromGrace
}

// What stops the sound after a note, by its MusicXML name.
const BREAKS: Record<string, Break> = {
  'breath-mark': 'breath',
  caesura: 'caesura',
}

const READ_ELSEWHERE = ['tied', 'slur', 'tuplet']

function readNotations(
  reader: MeasureReader,
  note: XmlElement,
  raw: RawEvent,
  played: Note | undefined,
): void {
  const { reporter } = reader.part
  const hasNotes = raw.event.notes.length > 0
  const drop = (element: XmlElement) => {
    if (element.attributes['type'] === 'stop') return
    reporter.dropped(elementName(element.name), reader.index)
  }
  for (const notation of childrenNamed(note, 'notations').flatMap(
    (notations) => notations.children,
  )) {
    if (READ_ELSEWHERE.includes(notation.name)) continue
    // MuseScore has a hammer-on or a pull-off here, on the whole chord.
    const onNote = notation.name === 'slide' ? played : undefined
    if (played && readLegato(reader, notation, raw, onNote)) continue
    if (notation.name === 'articulations') {
      for (const mark of notation.children) {
        const articulations = ARTICULATIONS[mark.name]
        const breakAfter = BREAKS[mark.name]
        if (articulations) addArticulations(raw.event, articulations)
        // Only a note has a breath mark or a caesura after it.
        else if (breakAfter && hasNotes) {
          raw.event.breakAfter = breakAfter
        } else if (!played || !readSlideOfItsOwn(reader, mark, played)) {
          drop(mark)
        }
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
        .filter((mark) => !readLegato(reader, mark, raw, played))
        .forEach(drop)
    } else if (notation.name === 'fermata') {
      readFermata(reader, notation, raw.event)
    } else if (!hasNotes) {
      // Only a note has an ornament, an arpeggio sign, or a glissando.
      if (notation.name === 'ornaments') notation.children.forEach(drop)
      else drop(notation)
    } else if (notation.name === 'ornaments') {
      readOrnaments(reader, notation, raw.event)
    } else if (notation.name === 'arpeggiate') {
      readArpeggio(reader, notation, raw.event)
    } else if (notation.name === 'glissando' || notation.name === 'slide') {
      readGlissando(notation, raw.event)
    } else {
      drop(notation)
    }
  }
}

function addArticulations(event: Event, added: Articulation[]): void {
  event.articulations = [...new Set([...(event.articulations ?? []), ...added])]
}

// The line after a held syllable starts at an `extend` on the syllable and
// ends at one that says `stop`, on a note with no syllable of that verse.
function readLyrics(
  reader: MeasureReader,
  note: XmlElement,
  raw: RawEvent,
): void {
  const { reporter, holds, openHolds } = reader.part
  const { event } = raw
  childrenNamed(note, 'lyric').forEach((lyric, index) => {
    const line = `${raw.voice} ${lyric.attributes['number'] ?? index + 1}`
    const extend = child(lyric, 'extend')?.attributes['type']
    // Two syllables sung on one note are joined by what an elision holds.
    const text = lyric.children
      .filter((part) => part.name === 'text' || part.name === 'elision')
      .map((part) => (part.name === 'elision' ? part.text || ' ' : part.text))
      .join('')
      .trim()
    if (!text) {
      const held = openHolds.get(line)
      if (held && extend === 'stop') {
        held.to = raw
        openHolds.delete(line)
      }
      return
    }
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
    const read = goesOn ? { verse, text, hyphenAfter: true } : { verse, text }
    const [kept] = lyricsWithin([read])
    if (!kept) {
      reporter.dropped(`Verses past ${MOST_VERSES}`, reader.index)
      return
    }
    if (kept.text !== text) {
      reporter.dropped(LETTERS_PAST_LONGEST, reader.index)
    }
    event.lyrics = [...lyrics, kept].toSorted((a, b) => a.verse - b.verse)
    openHolds.delete(line)
    if (hasChild(lyric, 'extend') && extend !== 'stop') {
      const hold = { from: raw, verse, to: undefined }
      holds.push(hold)
      openHolds.set(line, hold)
    }
  })
}
