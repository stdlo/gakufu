// A chord sheet, words with chord names over them or in brackets among
// them, into a lead sheet without its melody: the chords and the words in
// measures of rests. A chord sheet says nothing of measures or rhythm, so
// both are a guess, and the report says so first.

import { produce } from 'immer'
import { newScore } from '../measures.ts'
import { likelyKey } from '../midi/bars.ts'
import type { Score, TimeSignature } from '../model.ts'
import {
  createReporter,
  type ImportReport,
  type Reporter,
} from '../musicxml/report.ts'
import { BAR_LINE, chordsAbove } from '../tab/chordLine.ts'
import { plainLines, TabError } from '../tab/systems.ts'
import { readFacts, reportDirective, sectionOf, type Facts } from './facts.ts'
import { readLine } from './lines.ts'
import {
  eventsOf,
  measuresInBars,
  measuresOfBar,
  measuresOfChords,
  measuresOfLine,
  type SheetMeasure,
} from './measures.ts'
import {
  slotsInline,
  slotsOfWords,
  slotsUnder,
  syllablesIn,
  type Slot,
} from './slots.ts'

// The notes of the chord with this name, as semitones above C, or undefined
// for a name that is no chord's.
export type ChordTones = (name: string) => number[] | undefined

const COMMON_TIME: TimeSignature = { beats: 4, beatType: 4 }

// As many measures as a Gakufu file may hold.
const MOST_MEASURES = 10_000

type Sheet = {
  facts: Facts
  measures: SheetMeasure[]
  // Whether some of the measures are the text's own.
  hasBars: boolean
  // What the score has no place for, by the measure it was written at.
  details: Reporter
}

// Some pages are copied with a blank line after every line, which would
// part every line of chords from its words.
function withoutSpacing(lines: string[]): string[] {
  const written = lines.filter((line) => line.trim())
  const isSpaced =
    written.length > 1 &&
    lines.every((line, index) => !line.trim() || !lines[index + 1]?.trim())
  return isSpaced ? written : lines
}

function readSheet(text: string, chordTones: ChordTones): Sheet {
  const isChordName = (name: string) => chordTones(name) !== undefined
  const lines = withoutSpacing(plainLines(text)).map((line) =>
    readLine(line, isChordName),
  )
  const firstMusic = lines.findIndex(
    (line) =>
      line.kind === 'chords' || line.kind === 'inline' || sectionOf(line),
  )
  const heading = firstMusic === -1 ? lines.length : firstMusic
  const details = createReporter()
  const facts = readFacts(lines, heading, details)
  const time = facts.time ?? COMMON_TIME
  const measures: SheetMeasure[] = []
  let hasBars = false
  const add = (more: SheetMeasure[]) => {
    for (const measure of more) measures.push(measure)
  }
  const addLine = (slots: Slot[]) => add(measuresOfLine(slots, time))
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]
    if (!line) continue
    const at = measures.length
    const section = sectionOf(line)
    if (section) details.dropped(`Section name "${section}"`, at)
    let repeatCounts = line.repeatCounts
    if (line.kind === 'directive') reportDirective(line, at, details)
    else if (line.kind === 'remark') {
      details.dropped('Lines that are not sung, such as comments', at)
    } else if (line.kind === 'shape') {
      details.dropped('Chord shapes, such as "x02210"', at)
    } else if (line.kind === 'fact') {
      if (index >= heading) {
        details.dropped('Lines that are not sung, such as comments', at)
      }
    } else if (line.kind === 'words') {
      if (index >= heading) addLine(slotsOfWords(line.text))
    } else if (line.kind === 'inline') {
      const pieces = line.text.split(BAR_LINE)
      for (const piece of pieces) {
        const { slots, notes } = slotsInline(piece, isChordName)
        if (notes > 0) {
          details.dropped(
            'Notes in brackets that are not chord names',
            at,
            notes,
          )
        }
        if (pieces.length > 1) add(measuresOfBar(slots, time))
        else addLine(slots)
      }
      if (pieces.length > 1) hasBars = true
    } else if (line.chords) {
      const { repeatSigns, strays, marks } = line.chords
      if (repeatSigns > 0) details.dropped('Repeat signs', at, repeatSigns)
      if (strays > 0) {
        details.dropped(
          'Words on a line of chords, such as "(hold)"',
          at,
          strays,
        )
      }
      const again = marks.filter(({ kind }) => kind === 'again').length
      if (again > 0) {
        details.changed(
          '"%" signs, written out as the measure before',
          at,
          again,
        )
      }
      const next = lines[index + 1]
      const under = next?.kind === 'words' && !next.section ? next : undefined
      const before = measures.at(-1)
      if (marks.some(({ kind }) => kind === 'bar')) {
        hasBars = true
        add(measuresInBars(marks, under?.text ?? '', time, before))
      } else if (under) {
        addLine(slotsUnder(chordsAbove(line.chords), syllablesIn(under.text)))
      } else add(measuresOfChords(marks, before))
      if (under) {
        repeatCounts += under.repeatCounts
        index += 1
      }
    }
    if (repeatCounts > 0) {
      details.dropped(
        'Repeat counts, such as "x2": the music is written once',
        at,
        repeatCounts,
      )
    }
  }
  return { facts, measures, hasBars, details }
}

function chordsOf(measures: SheetMeasure[]): string[] {
  return measures.flatMap((measure) =>
    measure.flatMap(({ chord }) => (chord ? [chord] : [])),
  )
}

// Whether a text has chord names over or among its words.
export function holdsChordSheet(text: string, chordTones: ChordTones): boolean {
  try {
    return chordsOf(readSheet(text, chordTones).measures).length > 0
  } catch (error) {
    if (error instanceof TabError) return false
    throw error
  }
}

// Reads the chord sheet in a text. `chordTones` tells chord names from
// words. A score whose text gives no title has an empty one.
export function importChordSheet(
  text: string,
  id: string,
  chordTones: ChordTones,
): { score: Score; report: ImportReport } {
  if (!text.trim()) {
    throw new TabError(
      'There is no text here. Paste a tab, or words with chords over them.',
    )
  }
  const { facts, measures, hasBars, details } = readSheet(text, chordTones)
  const chords = chordsOf(measures)
  if (chords.length === 0) {
    throw new TabError(
      'There are no chords in this text. A chord sheet has chord names, ' +
        'such as G or Am7, on a line over the words or in brackets among ' +
        'them, and a tab has a line of dashes for each string.',
    )
  }
  if (measures.length > MOST_MEASURES) {
    throw new TabError(
      `The chord sheet is too long: it has ${measures.length} measures.`,
    )
  }

  const time = facts.time ?? COMMON_TIME
  const key =
    facts.key ?? likelyKey(chords.flatMap((name) => chordTones(name) ?? []))
  const reporter = createReporter()
  reporter.changed(
    hasBars
      ? 'Measures and rhythm: a chord sheet has no note lengths, so its ' +
          'words are spread evenly over each measure. Its bar lines are ' +
          'kept, and a line without them has a guess at measures, one for ' +
          'each chord'
      : 'Measures and rhythm: a chord sheet has no bar lines and no note ' +
          'lengths, so both are a guess: a measure for each chord, with its ' +
          'words spread evenly over it',
    0,
  )
  reporter.changed(
    'Melody: a chord sheet has none, so rests stand where it would be',
    0,
  )
  if (!facts.time) {
    reporter.changed(
      'Time signature: the text gives none, so ' +
        `${time.beats}/${time.beatType}`,
      0,
    )
  }
  if (!facts.key) {
    reporter.changed(
      'Key signature: the text gives none, so the one that fits the chords ' +
        'best',
      0,
    )
  }

  const score = produce(
    newScore({
      id,
      title: facts.title,
      instrument: 'guitar',
      key,
      time,
      measures: measures.length,
    }),
    (draft) => {
      const [part] = draft.parts
      if (!part) return
      if (facts.composer) draft.composer = facts.composer
      if (facts.tuning) part.tuning = facts.tuning
      if (facts.capo) part.capo = facts.capo
      part.staves[0]?.measures.forEach((measure, index) => {
        measure.voices = [{ events: eventsOf(measures[index] ?? [], time) }]
      })
    },
  )
  const last = measures.length - 1
  return {
    score,
    report: {
      items: [
        ...reporter.report.items,
        ...details.report.items.map((item) => ({
          ...item,
          firstMeasure: Math.min(last, item.firstMeasure),
        })),
      ],
    },
  }
}
