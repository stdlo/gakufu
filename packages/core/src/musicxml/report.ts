// What an import could not take over as it was, for the app to show.

import { LONGEST_TEXT } from '../fileValues.ts'
import type { Legato } from '../model.ts'

export type ImportReportItem = {
  what: string
  // Left out of the score, kept in another form, added to it as a guess to be
  // looked at, or cleared up: written as the page has it where the file has it
  // another way.
  outcome: 'dropped' | 'changed' | 'guessed' | 'tidied'
  count: number
  // The index in the score of the first measure it happened in.
  firstMeasure: number
  // Every measure it was tidied in or that lost notes by it, to be held against
  // the page.
  measures?: number[]
}

export type ImportReport = { items: ImportReportItem[] }

// The measures that have fewer notes than the file has for them.
export function measuresWithLostNotes({ items }: ImportReport): number[] {
  return items.flatMap(({ outcome, measures = [] }) =>
    outcome === 'dropped' ? measures : [],
  )
}

// What is left out of a syllable that has more letters than a score keeps.
export const LETTERS_PAST_LONGEST = `Letters of a syllable past ${LONGEST_TEXT.lyric}`

// What is said of a guitar's hammer-ons, pull-offs, and slides that lead to
// nothing.
export const LEGATO_LOST: Record<Legato, string> = {
  hammerOn: 'Hammer-ons with no note after them on their string',
  pullOff: 'Pull-offs with no note after them on their string',
  slide: 'Slides with no note after them on their string',
}

export type Reporter = {
  report: ImportReport
  dropped: (what: string, measure: number, count?: number) => void
  changed: (what: string, measure: number, count?: number) => void
  guessed: (what: string, measure: number, count?: number) => void
  tidied: (what: string, measure: number) => void
  lostNotes: (what: string, measure: number, count: number) => void
  // The same for what every part of a file repeats about a measure, such
  // as its barlines: it counts once, however many parts say it.
  shared: {
    dropped: (what: string, measure: number) => void
    changed: (what: string, measure: number) => void
  }
}

export function createReporter(): Reporter {
  const report: ImportReport = { items: [] }
  const itemOf = (outcome: ImportReportItem['outcome'], what: string) =>
    report.items.find(
      (candidate) => candidate.what === what && candidate.outcome === outcome,
    )
  const add = (
    outcome: ImportReportItem['outcome'],
    what: string,
    measure: number,
    count: number,
  ) => {
    const item = itemOf(outcome, what)
    if (item) {
      item.count += count
      item.firstMeasure = Math.min(item.firstMeasure, measure)
    } else {
      report.items.push({ what, outcome, count, firstMeasure: measure })
    }
  }
  // Names the measure in the item, once.
  const addNamed = (
    outcome: ImportReportItem['outcome'],
    what: string,
    measure: number,
    count: number,
  ) => {
    add(outcome, what, measure, count)
    const item = itemOf(outcome, what)
    if (!item) return
    const measures = new Set([...(item.measures ?? []), measure])
    item.measures = [...measures].toSorted((a, b) => a - b)
  }
  // The staves of a part are tidied one by one, and a measure counts once.
  const tidied = (what: string, measure: number) => {
    if (itemOf('tidied', what)?.measures?.includes(measure)) return
    addNamed('tidied', what, measure, 1)
  }
  const seen = new Set<string>()
  const addShared = (
    outcome: ImportReportItem['outcome'],
    what: string,
    measure: number,
  ) => {
    const once = `${measure} ${outcome} ${what}`
    if (!seen.has(once)) add(outcome, what, measure, 1)
    seen.add(once)
  }
  return {
    report,
    dropped: (what, measure, count = 1) => add('dropped', what, measure, count),
    changed: (what, measure, count = 1) => add('changed', what, measure, count),
    guessed: (what, measure, count = 1) => add('guessed', what, measure, count),
    tidied,
    lostNotes: (what, measure, count) =>
      addNamed('dropped', what, measure, count),
    shared: {
      dropped: (what, measure) => addShared('dropped', what, measure),
      changed: (what, measure) => addShared('changed', what, measure),
    },
  }
}

const SLIDES_OF_NO_NOTE = 'Falls, scoops, and other slides off a note'

const ELEMENT_NAMES: Record<string, string> = {
  'accordion-registration': 'Accordion registrations',
  bracket: 'Brackets',
  'breath-mark': 'Breath marks',
  caesura: 'Caesuras',
  capo: 'Capos (the notes keep their pitch)',
  coda: 'Coda signs',
  dashes: 'Dashed lines',
  bend: 'Bends',
  doit: SLIDES_OF_NO_NOTE,
  falloff: SLIDES_OF_NO_NOTE,
  'figured-bass': 'Figured bass',
  'hammer-on': 'Hammer-ons',
  'let-ring': 'Ties that let a note ring on',
  'non-arpeggiate': 'Non-arpeggio brackets',
  'other-dynamics': 'Text written as a dynamic',
  plop: SLIDES_OF_NO_NOTE,
  'pull-off': 'Pull-offs',
  scoop: SLIDES_OF_NO_NOTE,
  segno: 'Segno signs',
  spiccato: 'Spiccato marks',
  symbol: 'Symbols of other kinds',
  'wavy-line': 'Wavy lines',
}

// What to call a MusicXML element the model has no place for. One not in
// the list is called by its element name.
export function elementName(name: string): string {
  return ELEMENT_NAMES[name] ?? `MusicXML “${name}” elements`
}
