// MusicXML into a score. What the model has no place for is left out and
// listed in the report; only a file that is no MusicXML score at all is
// refused.

import {
  eventAt,
  SCHEMA_VERSION,
  type MeasureMeta,
  type Part,
  type Score,
} from '../model.ts'
import { namesThatFit } from '../names.ts'
import { readCredits } from './credits.ts'
import { placePedals } from '../pedalPlaces.ts'
import { reportPickup, startsShort } from '../pickup.ts'
import { placeLegatos } from '../legato.ts'
import { looseBetweenNotes } from '../repair.ts'
import { passesThrough } from '../unfold.ts'
import { gapRests } from '../fill.ts'
import {
  beatOf,
  measureTicks,
  quartersIn,
  TICKS_PER_QUARTER,
  voiceTicks,
} from '../ticks.ts'
import { assembleStaves, FILLED_GAPS, type RawPedal } from './assembleStaves.ts'
import { dropSpareBeams } from './keepBeams.ts'
import { checkMeasureCount, ScoreLength } from './limits.ts'
import { setUpPart } from './partSetup.ts'
import type { PartReader, RawMeasure } from './rawPart.ts'
import { emptyRawMeasure, readMeasure } from './readMeasure.ts'
import {
  createReporter,
  LEGATO_LOST,
  type ImportReport,
  type Reporter,
} from './report.ts'
import { applyTablature } from './tablature.ts'
import {
  child,
  childrenNamed,
  childText,
  MusicXmlError,
  parseXml,
  toNumber,
  type XmlElement,
} from './xml.ts'

export function importMusicXml(
  xml: string,
  id: string,
): { score: Score; report: ImportReport } {
  return importScoreElement(parseXml(xml), id, createReporter())
}

// The same from an XML tree that is already read. `reporter` may hold what
// was dropped on the way to it.
export function importScoreElement(
  root: XmlElement,
  id: string,
  reporter: Reporter,
): { score: Score; report: ImportReport } {
  if (root.name === 'score-timewise') {
    throw new MusicXmlError(
      'A score-timewise MusicXML file. Only score-partwise is read.',
    )
  }
  if (root.name !== 'score-partwise') {
    throw new MusicXmlError('The file is not a MusicXML score.')
  }
  const partElements = childrenNamed(root, 'part')
  const measureCount = partElements
    .map((part) => childrenNamed(part, 'measure').length)
    .reduce((most, count) => Math.max(most, count), 0)
  if (measureCount === 0) {
    throw new MusicXmlError('The MusicXML file has no measures.')
  }
  checkMeasureCount(partElements.length, measureCount)

  const length = new ScoreLength()
  const partList = child(root, 'part-list')
  const descriptions = partList ? childrenNamed(partList, 'score-part') : []
  const file = {
    octaveLinesStopEarly: isFromSibelius(root),
    musicFont: musicFontOf(root),
  }
  const read = partElements.map((element) =>
    importPart(
      element,
      descriptions.find(
        (description) =>
          description.attributes['id'] === element.attributes['id'],
      ),
      measureCount,
      reporter,
      length,
      file,
    ),
  )
  const measures = mergeMetas(
    read.map((part) => part.measures.map(({ meta }) => meta)),
    measureCount,
    reporter,
  )
  for (const { time } of measures) length.add(measureTicks(time) * read.length)
  reportRepeats(
    read.map((part) => part.measures),
    measures,
    reporter,
  )
  const header = readHeader(root, reporter)
  const score: Score = {
    id,
    schemaVersion: SCHEMA_VERSION,
    ...header,
    ...namesThatFit(header, reporter),
    parts: read.map(({ part }) => part),
    measures,
  }
  const [first] = measures
  if (first && startsShort(score)) {
    first.pickup = true
    reportPickup(reporter)
  }
  fillShortVoices(
    score,
    measures.map((_, index) =>
      read
        .map((part) => part.measures[index]?.end ?? 0)
        .reduce((latest, end) => Math.max(latest, end), 0),
    ),
    reporter,
  )
  dropLooseBetweenNotes(score, reporter)
  dropSpareBeams(score)
  return {
    score: withPedals(
      withLegatos(score, reporter),
      read.map(({ pedals }) => pedals),
      reporter,
    ),
    report: reporter.report,
  }
}

// Puts each part's pedals on its notes, once every measure is as long as it
// will be.
function withPedals(
  score: Score,
  pedals: RawPedal[][],
  reporter: Reporter,
): Score {
  const starts = [0]
  for (const [index, { time }] of score.measures.entries()) {
    const voices = score.parts.flatMap((part) =>
      part.staves.flatMap((staff) => staff.measures[index]?.voices ?? []),
    )
    const longest = Math.max(...voices.map(voiceTicks))
    starts.push((starts[index] ?? 0) + (longest || measureTicks(time)))
  }
  const end = starts.at(-1) ?? 0
  const at = ({ measure, tick }: RawPedal['down']) =>
    (starts[measure] ?? 0) + tick
  return pedals.reduce((written, ofPart, part) => {
    const timed = ofPart.map(({ staff, voice, down, up }) => ({
      staff,
      voice,
      down: at(down),
      up: up ? at(up) : end,
    }))
    return placePedals(written, part, timed, starts, ({ down }) => {
      const measure = starts.findLastIndex((start) => start <= down)
      reporter.dropped('Pedal marks with no note of their own', measure)
    })
  }, score)
}

function importPart(
  element: XmlElement,
  description: XmlElement | undefined,
  measureCount: number,
  reporter: Reporter,
  length: ScoreLength,
  file: Pick<PartReader, 'octaveLinesStopEarly' | 'musicFont'>,
): { part: Part; measures: RawMeasure[]; pedals: RawPedal[] } {
  const setup = setUpPart(element, description, reporter)
  const staffCount = setup.staffNumbers.length
  const reader: PartReader = {
    reporter,
    length,
    instrument: setup.part.instrument,
    staffNumbers: setup.staffNumbers,
    tabStaffNumbers: setup.tabStaffNumbers,
    writtenKeys: setup.writtenKeys,
    transposition: setup.transposition,
    ticksPerDivision: TICKS_PER_QUARTER,
    openSlurs: new Map(),
    openLegatos: new Map(),
    openHolds: new Map(),
    slashStyles: new Map(),
    ending: undefined,
    measures: Array.from({ length: measureCount }, () =>
      emptyRawMeasure(staffCount),
    ),
    slurs: [],
    legatos: [],
    holds: [],
    ...file,
  }
  childrenNamed(element, 'measure').forEach((measure, index) => {
    readMeasure(reader, measure, index)
  })
  if (setup.tabStaffNumbers.length > 0) {
    applyTablature(setup.part, reader.measures, reporter)
  }
  const { staves, pedals } = assembleStaves(reader, setup.startClefs, reporter)
  return {
    part: { ...setup.part, staves },
    measures: reader.measures,
    pedals,
  }
}

// The size of the music font of a file that says none, in points.
const USUAL_FONT = 20

function musicFontOf(root: XmlElement): number {
  const font = child(child(root, 'defaults'), 'music-font')
  return toNumber(font?.attributes['font-size']) || USUAL_FONT
}

// Whether a file says that Sibelius wrote it, itself or through a plugin.
// Sibelius stops an octave line before the last note under it, which
// MuseScore's reader knows a file of its by in the same way.
function isFromSibelius(root: XmlElement): boolean {
  const encoding = child(child(root, 'identification'), 'encoding')
  return (encoding ? childrenNamed(encoding, 'software') : []).some(
    ({ text }) => text.toLowerCase().includes('sibelius'),
  )
}

// Of a file's two titles the movement title is the piece's own: for a song
// in a collection, the work title names the collection.
function readHeader(
  root: XmlElement,
  reporter: Reporter,
): Pick<Score, 'title' | 'composer' | 'textAbove' | 'textBelow'> {
  const workTitle = childText(child(root, 'work'), 'work-title')
  const title = childText(root, 'movement-title') ?? workTitle ?? 'Untitled'
  if (workTitle && workTitle !== title) {
    reporter.dropped(`The title of the whole work, ${workTitle}`, 0)
  }
  const identification = child(root, 'identification')
  const creators = identification
    ? childrenNamed(identification, 'creator')
    : []
  const composers: string[] = []
  for (const creator of creators) {
    const name = creator.text.trim()
    if (!name) continue
    if (creator.attributes['type'] === 'composer') composers.push(name)
    else reporter.dropped('Credits other than the composer', 0)
  }
  if (childText(identification, 'rights')) {
    reporter.dropped('The copyright line', 0)
  }
  const composer = composers.join(', ')
  const known = [
    title,
    workTitle,
    composer,
    childText(identification, 'rights'),
    ...creators.map(({ text }) => text.trim()),
  ]
  return {
    title,
    ...(composer && { composer }),
    ...readCredits(root, known, reporter),
  }
}

// One meta for each measure from what every part says. Files often put
// tempo and endings in one part only, so the first part to say a thing
// about a measure is taken.
function mergeMetas(
  parts: Partial<MeasureMeta>[][],
  measureCount: number,
  reporter: Reporter,
): MeasureMeta[] {
  const metas: MeasureMeta[] = []
  for (let index = 0; index < measureCount; index += 1) {
    const said = parts.flatMap((part) => part[index] ?? [])
    const times = said.flatMap(({ time }) => time ?? [])
    const keys = said.flatMap(({ key }) => key ?? [])
    const time = times[0]
    const key = keys[0]
    if (
      times.some(
        (other) =>
          other.beats !== time?.beats || other.beatType !== time.beatType,
      ) ||
      keys.some(
        (other) => other.fifths !== key?.fifths || other.mode !== key.mode,
      )
    ) {
      reporter.dropped(
        'Keys and times that differ from the first part’s',
        index,
      )
    }
    const before = metas.at(-1)
    const carried = {
      time: time ?? before?.time ?? { beats: 4, beatType: 4 },
      key: key ?? before?.key ?? { fifths: 0, mode: 'major' as const },
    }
    // Each measure gets objects of its own, not one shared by several.
    const meta: MeasureMeta = {
      time: { ...carried.time },
      key: { ...carried.key },
    }
    const { tempo, tempoBeat, tempoWords } =
      said.find(
        (one) => one.tempo !== undefined || one.tempoWords !== undefined,
      ) ?? {}
    const ending = said.find((one) => one.ending !== undefined)?.ending
    const jump = said.find((one) => one.jump !== undefined)?.jump
    if (tempo !== undefined) meta.tempo = tempo
    if (tempoWords !== undefined) meta.tempoWords = tempoWords
    const rehearsal = said.find((one) => one.rehearsal)?.rehearsal
    if (rehearsal) meta.rehearsal = rehearsal
    if (jump) meta.jump = jump
    for (const sign of ['segno', 'coda', 'toCoda', 'fine'] as const) {
      if (said.some((one) => one[sign])) meta[sign] = true
    }
    // The time signature's own beat is left unsaid, so that it goes along
    // when the time signature is changed.
    if (tempoBeat && quartersIn(tempoBeat) !== quartersIn(beatOf(meta.time))) {
      meta.tempoBeat = tempoBeat
    }
    if (ending) meta.ending = [...ending]
    if (said.some((one) => one.pickup)) meta.pickup = true
    if (said.some((one) => one.repeatStart)) meta.repeatStart = true
    if (said.some((one) => one.repeatEnd)) meta.repeatEnd = true
    const starts = said.map((one) => one.starts)
    if (starts.includes('page')) meta.starts = 'page'
    else if (starts.includes('line')) meta.starts = 'line'
    metas.push(meta)
  }
  return metas
}

// The model plays a repeat as often as its endings say, and one with no
// endings twice. A file may ask for more, or for none.
function reportRepeats(
  parts: RawMeasure[][],
  measures: MeasureMeta[],
  reporter: Reporter,
): void {
  const passesAt = passesThrough(measures)
  for (const part of parts) {
    for (const [index, { repeatTimes }] of part.entries()) {
      if (repeatTimes === undefined || repeatTimes === 2) continue
      const passes = passesAt[index] ?? 1
      if (repeatTimes > passes || repeatTimes === 1) {
        reporter.shared.changed(
          repeatTimes === 1
            ? `Repeats to be played once, now ${passes} times`
            : `Repeats to be played ${repeatTimes} times, now ${passes}`,
          index,
        )
      }
    }
  }
}

// A glissando that the file leads to no note, and a tremolo from a note
// with no second note of its length after it in its measure, have nothing
// the model can draw them to.
function dropLooseBetweenNotes(score: Score, reporter: Reporter): void {
  for (const { ref, mark } of looseBetweenNotes(score)) {
    delete eventAt(score, ref)[mark]
    reporter.dropped(
      mark === 'glissando'
        ? 'Glissandos with no note after them'
        : 'Tremolos between two notes with no second note of their length',
      ref.measure,
    )
  }
}

// A guitar's notes that lead from one to the next, both on one string. Where
// no string has both, or no note follows, there is nothing to lead to.
function withLegatos(score: Score, reporter: Reporter): Score {
  const placed = placeLegatos(score)
  for (const { ref, legato } of placed.lost) {
    reporter.dropped(LEGATO_LOST[legato], ref.measure)
  }
  return placed.score
}

// A first voice that stops early is filled up with rests as far as the file
// goes in its measure, in any voice or in empty time, at most to the barline.
// A measure the file leaves short stays short, and so does a voice after the
// first, which may end with its last note.
function fillShortVoices(
  score: Score,
  ends: number[],
  reporter: Reporter,
): void {
  score.measures.forEach((meta, index) => {
    const staffMeasures = score.parts.flatMap((part) =>
      part.staves.flatMap((staff) => staff.measures[index] ?? []),
    )
    const whole = measureTicks(meta.time)
    const longest = staffMeasures
      .flatMap(({ voices }) => voices.map(voiceTicks))
      .reduce(
        (most, ticks) => Math.max(most, ticks),
        Math.round(ends[index] ?? 0),
      )
    const target = longest === 0 ? whole : Math.min(whole, longest)
    for (const { voices } of staffMeasures) {
      const [voice] = voices
      if (!voice) continue
      const length = voiceTicks(voice)
      if (length >= target) continue
      const isUnused = voice.events.length === 0
      const tuplet = voice.events.at(-1)?.duration.tuplet
      const rests = gapRests(length, target - length, meta.time, tuplet)
      voice.events.push(...rests)
      if (!isUnused && rests.length > 0) reporter.changed(FILLED_GAPS, index)
    }
  })
}
