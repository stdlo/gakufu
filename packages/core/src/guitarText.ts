// A guitarist's text into a score: a tab, words with chords over them or in
// brackets among them, or both one after the other, as a sheet with a tab of
// its intro is.

import { produce } from 'immer'
import { setAside } from './chordsheet/aside.ts'
import { readFacts, reportUnsung, type Facts } from './chordsheet/facts.ts'
import { hasChord, readLine, type SheetLine } from './chordsheet/lines.ts'
import { eventsOf } from './chordsheet/measures.ts'
import { chordsOf, readSheet, type Sheet } from './chordsheet/music.ts'
import { newScore } from './measures.ts'
import { likelyKey } from './midi/bars.ts'
import type { KeySignature, Score, TimeSignature } from './model.ts'
import {
  createReporter,
  type ImportReport,
  type Reporter,
} from './musicxml/report.ts'
import { splitGap, type Gap } from './tab/around.ts'
import {
  midisOf,
  readRow,
  readTab,
  writeTabs,
  type Guitar,
  type TabMusic,
  type TabRow,
} from './tab/music.ts'
import { findSystems, plainLines, TabError } from './tab/systems.ts'
import { timeByAllLetters } from './tab/timing.ts'
import { chooseTuning } from './tab/tuning.ts'
import type { IsChordName } from './tab/words.ts'

// The notes of the chord with this name, as semitones above C, or undefined
// for a name that is no chord's.
export type ChordTones = (name: string) => number[] | undefined

const COMMON_TIME: TimeSignature = { beats: 4, beatType: 4 }

// As many measures as a Gakufu file may hold.
const MOST_MEASURES = 10_000

// A text as its systems and the lines around them: `gaps` has one before
// each system and one after the last.
type Layout = { rows: TabRow[]; gaps: Gap[]; otherSystems: number }

// The words of a tab with no chord sheet around it are about the tab.
function withoutSheets(gaps: Gap[]): Gap[] {
  return gaps.map(({ before, sheet, after }, index) =>
    index === gaps.length - 1
      ? { before: [...before, ...sheet, ...after], sheet: [], after: [] }
      : { before, sheet: [], after: [...sheet, ...after] },
  )
}

function layOut(text: string, isChordName: IsChordName): Layout {
  const { systems, below, otherSystems } = findSystems(text)
  const lines = setAside(
    [...systems.map(({ above }) => above), below].map((group) =>
      group.map((line) => readLine(line, isChordName)),
    ),
  )
  const read = systems.map(({ strings }, system) => {
    const above = lines[system] ?? []
    const row = readRow(strings, system, above)
    return { row, gap: splitGap(above, row.over.from) }
  })
  const last = lines.at(-1) ?? []
  const found = [...read.map(({ gap }) => gap), splitGap(last, last.length)]
  const hasSheet = found.some(({ sheet }) => sheet.some(hasChord))
  const gaps = hasSheet ? found : withoutSheets(found)
  const rows = read.map(({ row }, system) => ({
    ...row,
    above: gaps[system]?.after ?? [],
    below: gaps[system + 1]?.before ?? [],
  }))
  return { rows, gaps, otherSystems }
}

type Music = { tabs: TabMusic[]; sheets: Sheet[]; measures: number }

// Reads the systems and the sheets in the order of the text. Systems with no
// sheet between them are one tab, so that rows without bar lines run on.
function readMusic(
  { rows, gaps }: Layout,
  time: TimeSignature,
  used: Set<SheetLine>,
  isChordName: IsChordName,
  reporter: Reporter,
): Music {
  const overs = rows.map(({ over }) => over)
  const music: Music = { tabs: [], sheets: [], measures: 0 }
  let together: TabRow[] = []
  const endTab = () => {
    if (together.length === 0) return
    const { measures: first } = music
    const tab = readTab(together, overs, first, time, used, reporter)
    music.tabs.push(tab)
    music.measures += tab.measures
    together = []
  }
  gaps.forEach(({ sheet: lines }, index) => {
    if (lines.length > 0) {
      endTab()
      const sheet = readSheet(
        lines.filter((line) => !used.has(line)),
        music.measures,
        time,
        isChordName,
        reporter,
      )
      music.sheets.push(sheet)
      music.measures += sheet.measures.length
    }
    const row = rows[index]
    if (row) together.push(row)
  })
  endTab()
  return music
}

// Tells of what is a guess, the measures and the rhythm first, and of what
// is assumed because the text does not say.
function reportGuesses(
  { tabs, sheets }: Music,
  facts: Facts,
  time: TimeSignature,
  strings: number,
  reporter: Reporter,
): void {
  const [sheet] = sheets
  if (sheet) {
    reporter.changed(
      sheets.some(({ hasBars }) => hasBars)
        ? 'Measures and rhythm: a chord sheet has no note lengths, so its ' +
            'words are spread evenly over each measure. Its bar lines are ' +
            'kept, and a line without them has a guess at measures, one for ' +
            'each chord'
        : 'Measures and rhythm: a chord sheet has no bar lines and no note ' +
            'lengths, so both are a guess: a measure for each chord, with its ' +
            'words spread evenly over it',
      sheet.first,
    )
    reporter.changed(
      'Melody: a chord sheet has none, so rests stand where it would be',
      sheet.first,
    )
  }
  for (const { first, guessed } of tabs) {
    if (guessed > 0) {
      reporter.changed(
        'Rhythm: a text tab does not say how long its notes last, so their ' +
          'lengths are a guess from how they are spaced',
        first,
        guessed,
      )
    }
  }
  const runningOn = tabs.find(({ isRunningOn }) => isRunningOn)
  if (runningOn) {
    reporter.changed(
      `Bar lines: the tab has none, so it is cut into measures of ` +
        `${time.beats}/${time.beatType}`,
      runningOn.first,
    )
  }
  if (!facts.time) {
    reporter.changed(
      'Time signature: the text gives none, so ' +
        `${time.beats}/${time.beatType}`,
      0,
    )
  }
  if (!facts.key) {
    const fitted = tabs.length > 0 ? 'notes and the chords' : 'chords'
    reporter.changed(
      sheets.length > 0
        ? `Key signature: the text gives none, so the one that fits the ${fitted} best`
        : 'Key signature: a tab has none, so the one that fits the notes best',
      0,
    )
  }
  if (strings !== 6) {
    reporter.changed(
      `Instrument: the tab has ${strings} strings, and is now a guitar part ` +
        'with that tuning',
      0,
    )
  }
}

// Writes the music into a score for guitar that has as many measures of rest.
function writeMusic(
  empty: Score,
  { tabs, sheets }: Music,
  guitar: Guitar,
  key: KeySignature,
  time: TimeSignature,
): Score {
  const withSheets = produce(empty, ({ parts: [part] }) => {
    if (!part) return
    part.tuning = guitar.tuning
    if (guitar.capo > 0) part.capo = guitar.capo
    if (tabs.length > 0) part.showTab = true
    for (const { first, measures } of sheets) {
      measures.forEach((slots, index) => {
        const measure = part.staves[0]?.measures[first + index]
        if (measure) measure.voices = [{ events: eventsOf(slots, time) }]
      })
    }
  })
  return writeTabs(withSheets, tabs, guitar, key, time)
}

// Whether a text has chord names over or among its words.
export function holdsChordSheet(text: string, chordTones: ChordTones): boolean {
  const isChordName = (name: string) => chordTones(name) !== undefined
  try {
    return plainLines(text).some((line) =>
      hasChord(readLine(line, isChordName)),
    )
  } catch (error) {
    if (error instanceof TabError) return false
    throw error
  }
}

// Reads the tab and the chord sheet in a text. `chordTones` tells chord names
// from words. A score whose text gives no title has an empty one.
export function importGuitarText(
  text: string,
  id: string,
  chordTones: ChordTones,
): { score: Score; report: ImportReport } {
  if (!text.trim()) {
    throw new TabError(
      'There is no text here. Paste a tab, or words with chords over them.',
    )
  }
  const isChordName = (name: string) => chordTones(name) !== undefined
  const layout = layOut(text, isChordName)
  const { rows, gaps, otherSystems } = layout
  const hasTab = rows.length > 0
  const hasSheet = gaps.some(({ sheet }) => sheet.length > 0)
  const bars = rows.flatMap((row) => row.bars)
  if (!hasTab && !hasSheet) {
    throw new TabError(
      'There are no chords in this text. A chord sheet has chord names, ' +
        'such as G or Am7, on a line over the words or in brackets among ' +
        'them, and a tab has a line of dashes for each string.',
    )
  }
  if (!hasSheet && !bars.some(({ onsets }) => onsets.length > 0)) {
    throw new TabError('The tab has no fret numbers, so there are no notes.')
  }

  const strings = rows[0]?.strings.length ?? 6
  const overs = rows.map(({ over }) => over)
  const heading = gaps[0]?.before ?? []
  const others = gaps.flatMap(({ before, sheet, after }, index) => [
    ...(index === 0 ? [] : before),
    // Whatever else a sheet has is its music.
    ...sheet.filter(({ kind }) => kind === 'fact' || kind === 'directive'),
    ...after,
  ])
  const { facts, used } = readFacts(heading, others, strings)
  for (const { lettered } of overs) if (lettered) used.add(lettered)
  const time = facts.time ?? timeByAllLetters(bars, overs) ?? COMMON_TIME

  // These come after what was guessed for the whole score.
  const details = createReporter()
  reportUnsung(
    heading,
    used,
    'Lines of words before the music, such as the artist',
    0,
    details,
  )
  const music = readMusic(layout, time, used, isChordName, details)
  const { tabs, sheets, measures } = music
  if (measures > MOST_MEASURES) {
    throw new TabError(
      `The ${hasTab ? 'tab' : 'chord sheet'} is too long: it has ` +
        `${measures} measures.`,
    )
  }
  const guitar: Guitar = {
    tuning: chooseTuning(rows, facts.tuning, strings, details),
    capo: facts.capo ?? 0,
  }
  // Chords are named as they are fingered over a capo. Beside notes, which
  // are written as they sound, they are counted as they sound too.
  const raised = hasTab ? guitar.capo : 0
  const key =
    facts.key ??
    likelyKey([
      ...midisOf(tabs, guitar),
      ...sheets
        .flatMap(chordsOf)
        .flatMap((name) => chordTones(name) ?? [])
        .map((tone) => tone + raised),
    ])

  const reporter = createReporter()
  reportGuesses(music, facts, time, strings, reporter)
  if (otherSystems > 0) {
    reporter.dropped(
      `Rows of strings that do not have ${strings} strings`,
      0,
      otherSystems,
    )
  }

  const empty = newScore({
    id,
    title: facts.title,
    instrument: 'guitar',
    key,
    time,
    measures,
  })
  if (facts.composer) empty.composer = facts.composer
  return {
    score: writeMusic(empty, music, guitar, key, time),
    report: {
      items: [
        ...reporter.report.items,
        ...details.report.items.map((item) => ({
          ...item,
          firstMeasure: Math.min(measures - 1, item.firstMeasure),
        })),
      ],
    },
  }
}
