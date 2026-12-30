// A guitarist's text into a score: a tab, words with chords over them or in
// brackets among them, or both one after the other, as a sheet with a tab of
// its intro is. The app fetches this when a score is made of a text; what tells
// such a text from any other is in `chordsheet/holds.ts`.

import { produce } from 'immer'
import { setAside } from './chordsheet/aside.ts'
import { readFacts, reportUnsung, type KnownFacts } from './chordsheet/facts.ts'
import { hasChord, readLine, type SheetLine } from './chordsheet/lines.ts'
import { eventsOf } from './chordsheet/measures.ts'
import { reportGuesses } from './chordsheet/guesses.ts'
import type { ChordTones } from './chordsheet/holds.ts'
import { fittingKey } from './chordsheet/key.ts'
import { chordsOf, readSheet, type Sheet } from './chordsheet/music.ts'
import { placeLegatos } from './legato.ts'
import { newScore } from './measures.ts'
import type { KeySignature, Score, TimeSignature } from './model.ts'
import { namesThatFit } from './names.ts'
import {
  createReporter,
  LEGATO_LOST,
  LETTERS_PAST_LONGEST,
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
import { findSystems, TabError } from './tab/systems.ts'
import { timeByAllLetters } from './tab/timing.ts'
import { chooseTuning, semitonesAboveNames } from './tab/tuning.ts'
import type { IsChordName } from './tab/words.ts'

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

// Writes the music into a score for guitar that has as many measures of rest,
// and reports the syllables it had to cut.
function writeMusic(
  empty: Score,
  { tabs, sheets }: Music,
  guitar: Guitar,
  key: KeySignature,
  time: TimeSignature,
  reporter: Reporter,
): Score {
  const withSheets = produce(empty, ({ parts: [part] }) => {
    if (!part) return
    part.tuning = guitar.tuning
    if (guitar.capo > 0) part.capo = guitar.capo
    if (tabs.length > 0) part.showTab = true
    for (const { first, measures } of sheets) {
      measures.forEach((slots, index) => {
        const measure = part.staves[0]?.measures[first + index]
        if (!measure) return
        const events = eventsOf(slots, time, () =>
          reporter.dropped(LETTERS_PAST_LONGEST, first + index),
        )
        measure.voices = [{ events }]
      })
    }
  })
  return writeTabs(withSheets, tabs, guitar, key, time)
}

// Reads the tab and the chord sheet in a text, whose chords are names over
// rests. `chordTones` tells chord names from words, and what is known of the
// song besides its text comes before what that says. A score whose text gives
// no title has an empty one. A tab says where each note is fretted, so its
// staff has no octave lines.
export function importGuitarText(
  text: string,
  id: string,
  chordTones: ChordTones,
  known: KnownFacts = {},
): { score: Score; report: ImportReport } {
  if (!text.trim()) {
    throw new TabError('No text here. Paste a tab or a chord sheet.')
  }
  const isChordName = (name: string) => chordTones(name) !== undefined
  const layout = layOut(text, isChordName)
  const { rows, gaps, otherSystems } = layout
  const hasTab = rows.length > 0
  const hasSheet = gaps.some(({ sheet }) => sheet.length > 0)
  const bars = rows.flatMap((row) => row.bars)
  if (!hasTab && !hasSheet) {
    throw new TabError('No chord names and no tab lines in this text.')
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
  const { facts, used } = readFacts(heading, others, strings, known)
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
  const names = sheets.flatMap(chordsOf)
  const reporter = createReporter()
  reportGuesses(music, facts, time, strings, reporter)
  // Chords are named as they are fingered over a capo. Beside notes, which
  // are written as they sound, they are counted as they sound too.
  const named = names.flatMap((name) => chordTones(name) ?? [])
  const raised = hasTab ? semitonesAboveNames(guitar) : 0
  const key = facts.key ?? fittingKey(midisOf(tabs, guitar), named, raised)

  if (otherSystems > 0) {
    reporter.dropped(
      `Rows of strings that do not have ${strings} strings`,
      0,
      otherSystems,
    )
  }

  const titled = namesThatFit(
    facts.composer
      ? { title: facts.title, composer: facts.composer }
      : { title: facts.title },
    reporter,
  )
  const empty = newScore({
    id,
    title: titled.title,
    instrument: 'guitar',
    key,
    time,
    measures,
  })
  if (titled.composer) empty.composer = titled.composer
  const played = writeMusic(empty, music, guitar, key, time, reporter)
  const { score, lost } = placeLegatos(played)
  for (const { ref, legato } of lost) {
    details.dropped(LEGATO_LOST[legato], ref.measure)
  }
  return {
    score,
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
