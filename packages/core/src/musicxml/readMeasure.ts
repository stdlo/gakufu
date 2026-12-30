// Reads one measure of a part, element by element in the file's order:
// `backup` and `forward` move the time at which the next element applies.

import type { MeasureMeta } from '../model.ts'
import { transposeKey } from '../pitch.ts'
import { areTempoWords, readTempoWords } from '../tempoWords.ts'
import { measureTicks, TICKS_PER_QUARTER } from '../ticks.ts'
import { checkMeasureLength } from './limits.ts'
import { readTransposition, staffNumberOf } from './partSetup.ts'
import {
  moveTo,
  staffIndex,
  type MeasureReader,
  type PartReader,
  type RawMeasure,
} from './rawPart.ts'
import { readDirection, readHarmonyMark, readSound } from './readDirection.ts'
import { reportGraceLeft } from './readGrace.ts'
import { readNote } from './readNote.ts'
import { readSlashStyle } from './readSlash.ts'
import { readClef, readKey, readPasses, readTime } from './readValues.ts'
import { elementName } from './report.ts'
import {
  child,
  childNumber,
  childrenNamed,
  childText,
  toNumber,
  type XmlElement,
} from './xml.ts'

// Playback settings and what groups or points at notes, which say nothing
// about them.
const NOT_MUSIC = ['listening', 'grouping', 'link', 'bookmark']
const PLAIN_BARLINES = ['regular', 'light-heavy', 'heavy-light', 'none']
const REPEATED_CONTENT = ['beat-repeat', 'measure-repeat']

export function readMeasure(
  part: PartReader,
  measure: XmlElement,
  index: number,
): void {
  const raw = part.measures[index]
  if (!raw) return
  const reader: MeasureReader = {
    part,
    index,
    raw,
    position: 0,
    end: 0,
    lastStart: 0,
    chordIsInTremolo: false,
    changes: [],
    tempos: [],
    tempoWords: [],
    signs: [],
    jumpWords: [],
    earlySlurStops: new Map(),
    grace: new Map(),
  }
  // An ending goes on until it is stopped, in this measure or a later one.
  if (part.ending) raw.meta.ending = part.ending
  if (measure.attributes['implicit'] === 'yes') raw.meta.pickup = true
  for (const element of measure.children) readElement(reader, element)
  reportGraceLeft(reader)
  raw.end = reader.end
  applyChanges(reader)
  applyTempo(reader)
  applySigns(reader)
}

function readElement(reader: MeasureReader, element: XmlElement): void {
  const ticks =
    (childNumber(element, 'duration') ?? 0) * reader.part.ticksPerDivision
  switch (element.name) {
    case 'note':
      readNote(reader, element)
      break
    case 'backup':
      moveTo(reader, reader.position - ticks)
      break
    case 'forward':
      moveTo(reader, reader.position + ticks)
      break
    case 'attributes':
      readAttributes(reader, element)
      break
    case 'direction':
      readDirection(reader, element)
      break
    case 'harmony':
      readHarmonyMark(reader, element)
      break
    case 'sound':
      readSound(reader, element, reader.position)
      break
    case 'barline':
      readBarline(reader, element)
      break
    case 'print':
      readPrint(reader, element)
      break
    default:
      if (!NOT_MUSIC.includes(element.name)) {
        reader.part.reporter.dropped(elementName(element.name), reader.index)
      }
  }
}

// Of how the page was laid out, only where its lines and pages started is
// kept.
function readPrint({ index, raw }: MeasureReader, print: XmlElement): void {
  if (index === 0) return
  if (print.attributes['new-page'] === 'yes') raw.meta.starts = 'page'
  else if (print.attributes['new-system'] === 'yes') raw.meta.starts ??= 'line'
}

function readAttributes(reader: MeasureReader, attributes: XmlElement): void {
  const { part, index } = reader
  const divisions = childNumber(attributes, 'divisions')
  if (divisions !== undefined && divisions > 0) {
    part.ticksPerDivision = TICKS_PER_QUARTER / divisions
  }
  const transpose = child(attributes, 'transpose')
  if (transpose) {
    part.transposition = readTransposition(transpose, part.writtenKeys)
  }
  readKeyChange(reader, attributes)
  readTimeChange(reader, attributes)
  readClefs(reader, attributes)
  for (const style of childrenNamed(attributes, 'measure-style')) {
    for (const mark of style.children) {
      if (mark.name === 'slash') readSlashStyle(part, style, mark)
      const isStart = mark.attributes['type'] !== 'stop'
      if (REPEATED_CONTENT.includes(mark.name) && isStart) {
        part.reporter.dropped('Signs that repeat a beat or a measure', index)
      }
    }
  }
}

function readKeyChange(reader: MeasureReader, attributes: XmlElement): void {
  const { part, index, changes, position: tick } = reader
  const { shared } = part.reporter
  const element = child(attributes, 'key')
  if (!element) return
  const written = readKey(element)
  if (!written) {
    shared.dropped('Key signatures of an unusual kind', index)
    return
  }
  const mode = childText(element, 'mode') ?? 'none'
  if (!['major', 'minor', 'none'].includes(mode)) {
    shared.changed(`Keys in ${mode} mode, now major`, index)
  }
  const { key } = transposeKey(written, part.transposition)
  changes.push({
    tick,
    apply: ({ meta }) => {
      meta.key = key
    },
    reportInside: () => shared.dropped('Key changes inside a measure', index),
  })
}

function readTimeChange(reader: MeasureReader, attributes: XmlElement): void {
  const { part, index, changes, position: tick } = reader
  const { shared } = part.reporter
  const element = child(attributes, 'time')
  if (!element) return
  const time = readTime(element)
  if (!time) {
    shared.dropped('Time signatures with no fixed length', index)
    return
  }
  checkMeasureLength(measureTicks(time), index)
  const isAdded =
    childrenNamed(element, 'beats').length > 1 ||
    childText(element, 'beats')?.includes('+')
  if (isAdded) {
    shared.changed('Time signatures made of several, now added up', index)
  }
  changes.push({
    tick,
    apply: ({ meta }) => {
      meta.time = time
    },
    reportInside: () => shared.dropped('Time changes inside a measure', index),
  })
}

function readClefs(reader: MeasureReader, attributes: XmlElement): void {
  const { part, index, changes, position: tick } = reader
  for (const element of childrenNamed(attributes, 'clef')) {
    const staff = staffIndex(part, staffNumberOf(element))
    if (staff === undefined) continue
    // Tablature that is read as notation gets the guitar's usual clef.
    const isTab = childText(element, 'sign') === 'TAB'
    const { semitones } = part.transposition
    const { clef, isExact } = readClef(
      element,
      isTab || semitones === -12 ? -1 : semitones === 12 ? 1 : 0,
    )
    if (!isExact && !isTab) {
      part.reporter.changed(
        'Clefs other than treble and bass, now the nearer of the two',
        index,
      )
    }
    changes.push({
      tick,
      apply: ({ clefs }, from) => {
        clefs.push({ staff, tick: from, clef })
      },
    })
  }
}

// A change at the start of the measure applies to it, and one at its end
// to the next measure, which is where it stands in print. A clef among the
// notes applies from where it stands. A key or a time there applies from the
// next measure on, and is reported.
function applyChanges(reader: MeasureReader): void {
  const { part, index, changes, end } = reader
  const next = part.measures[index + 1]
  for (const change of changes.toSorted((a, b) => a.tick - b.tick)) {
    const isInside = change.tick >= 1 && change.tick < end - 1
    if (change.tick < 1 || (isInside && !change.reportInside)) {
      change.apply(reader.raw, isInside ? change.tick : 0)
      continue
    }
    if (isInside) change.reportInside?.()
    if (next) change.apply(next, 0)
  }
}

// A measure holds one tempo, at its start: a number, words, or both. Words
// that name a speed say the number themselves, so one that is not printed is
// kept beside them only when it is another. How a program plays a "rit." or an
// "a tempo" is not kept: that is a number that comes with the words or after
// them, and is not printed.
function applyTempo(reader: MeasureReader): void {
  const { shared } = reader.part.reporter
  const { meta } = reader.raw
  const byTick = <Marked extends { tick: number }>(marks: Marked[]) =>
    marks.toSorted((a, b) => a.tick - b.tick)
  const [words, ...moreWords] = byTick(reader.tempoWords)
  const meaning = words && readTempoWords(words.words)
  const isOfWords = ({ tick, value }: { tick: number; value: number }) =>
    words !== undefined &&
    meaning !== undefined &&
    (meaning.kind === 'tempo' ? meaning.tempo === value : tick > words.tick - 1)
  const [first, ...later] = byTick(reader.tempos).filter(
    (tempo) => tempo.isPrinted || !isOfWords(tempo),
  )
  if (first) {
    meta.tempo = first.value
    if (first.beat) meta.tempoBeat = first.beat
  }
  if (words && areTempoWords(words.words)) {
    meta.tempoWords = words.words
    if (!meaning && !first) {
      shared.changed(
        'Tempo words that give no speed, kept with no change of speed',
        reader.index,
      )
    }
  } else if (words) {
    shared.dropped('Tempo words too long to keep', reader.index)
  }
  if ((first?.tick ?? 0) >= 1 || (words?.tick ?? 0) >= 1) {
    shared.changed(
      'Tempo changes inside a measure, now at its start',
      reader.index,
    )
  }
  if (
    later.some((tempo) => tempo.value !== first?.value) ||
    moreWords.length > 0
  ) {
    shared.dropped('Tempo changes after the first in a measure', reader.index)
  }
}

// A sign that no `sound` explains is where a jump goes to, unless it is
// printed with the words of one: the coda sign of "To Coda", or the segno of
// "D.S.".
function applySigns({ signs, jumpWords, raw }: MeasureReader): void {
  for (const { said } of jumpWords) Object.assign(raw.meta, said)
  for (const { name, tick } of signs) {
    const isInWords = jumpWords.some(
      ({ said, tick: at }) =>
        Math.abs(at - tick) < 1 &&
        (name === 'segno' ? said.jump?.startsWith('ds') : namesCoda(said)),
    )
    if (!isInWords) raw.meta[name] = true
  }
}

function namesCoda({ toCoda, jump }: Partial<MeasureMeta>): boolean {
  return toCoda === true || jump === 'dcAlCoda' || jump === 'dsAlCoda'
}

function readBarline(reader: MeasureReader, barline: XmlElement): void {
  const { part, index } = reader
  const { meta } = reader.raw
  const { shared } = part.reporter
  if (barline.attributes['location'] === 'middle') {
    shared.dropped('Barlines inside a measure', index)
    return
  }
  if (!PLAIN_BARLINES.includes(childText(barline, 'bar-style') ?? 'regular')) {
    shared.dropped('Double, dashed, and other special barlines', index)
  }
  for (const ending of childrenNamed(barline, 'ending')) {
    const passes = readPasses(ending)
    if (ending.attributes['type'] !== 'start') {
      part.ending = undefined
    } else if (passes.length > 0) {
      meta.ending = passes
      part.ending = passes
    } else {
      part.ending = undefined
      shared.dropped('Endings with no usable number', index)
    }
  }
  const repeat = child(barline, 'repeat')
  if (repeat?.attributes['direction'] === 'forward') meta.repeatStart = true
  if (repeat?.attributes['direction'] === 'backward') {
    meta.repeatEnd = true
    reader.raw.repeatTimes = toNumber(repeat.attributes['times'])
  }
  for (const mark of barline.children) {
    // A sign on a measure's left barline is at its start, where the model
    // has it. One on a right barline belongs to the measure after.
    const isSign = mark.name === 'segno' || mark.name === 'coda'
    if (isSign && barline.attributes['location'] === 'left') {
      meta[mark.name === 'segno' ? 'segno' : 'coda'] = true
    } else if (isSign || mark.name === 'wavy-line') {
      shared.dropped(elementName(mark.name), index)
    }
    // A fermata is kept on a note or a rest, which a barline is not.
    if (mark.name === 'fermata') shared.dropped('Fermatas on a barline', index)
  }
}

export function emptyRawMeasure(staves: number): RawMeasure {
  return {
    staves: Array.from({ length: staves }, () => []),
    markings: [],
    hairpins: [],
    pedals: [],
    octaveLines: [],
    fretted: [],
    clefs: [],
    meta: {},
    end: 0,
    repeatTimes: undefined,
  }
}
