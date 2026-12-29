// The words a PDF holds as text, put where a score has a place for them:
// its title and composer, tempo words, chord names over the notes they
// stand over, and lyrics under the notes they stand under. A word goes
// onto a note only where that is sure; what is left is told of.

import {
  areAboutSpeed,
  areTempoWords,
  createReporter,
  eventStarts,
  namesThatFit,
  setChordSymbol,
  setLyric,
  TICKS_PER_QUARTER,
  type ImportReportItem,
  type Reporter,
  type Score,
  type Voice,
} from '@gakufu/core'
import type { Layout, MeasureBox } from '@gakufu/omr-client'
import { parseChord } from '@gakufu/theory'
import type { PageRead, StaffPlace } from './layout.ts'

// A run of text of a page, in the pixels of the page's picture.
export type Word = {
  text: string
  left: number
  right: number
  // Where the letters stand.
  baseline: number
  // The height of its letters.
  size: number
}

// A page as it was read, with its words when it is a PDF's.
export type PageOfWords = PageRead & { words?: Word[] }

const NO_WORDS =
  'Lyrics, chord names, and the title: a scan has no words to read'
const LYRICS_NOT_PLACED =
  'Lyrics in a measure with more or fewer syllables than notes'
const CHORDS_NOT_PLACED = 'Chord names that stand over no one note'

// Marks under a staff that are not sung.
const NOT_SUNG =
  /^(\d+|[pf]{1,3}|m[pf]|s?fz?|fp|cresc|dim|decresc|rit|rall|accel|ped)\.?$/i
const HYPHEN = /^[-‐‑–—]+$/
const EXTENDER = /^_+$/

// How far over a staff chord names and tempo words stand, and how far
// under it lyrics do, in the distance between two of its lines.
const OVER = 10
const UNDER = 14
// A chord name is over a note when it starts within this of it, in the
// same distance, and no other note is nearly as near.
const NEAR = 3

type Token = { text: string; left: number; right: number; baseline: number }

// Each word of a run on its own, placed by its share of the run's letters.
function tokensOf(word: Word): Token[] {
  const width = (word.right - word.left) / Math.max(word.text.length, 1)
  return [...word.text.matchAll(/\S+/g)].map((found) => ({
    text: found[0],
    left: word.left + width * found.index,
    right: word.left + width * (found.index + found[0].length),
    baseline: word.baseline,
  }))
}

type Line = { baseline: number; tokens: Token[] }

// The tokens in lines from the top, each line from the left.
function linesOf(tokens: Token[], apart: number): Line[] {
  const lines: Line[] = []
  for (const token of tokens.toSorted((a, b) => a.baseline - b.baseline)) {
    const line = lines.at(-1)
    if (line && token.baseline - line.baseline <= apart) {
      line.tokens.push(token)
    } else lines.push({ baseline: token.baseline, tokens: [token] })
  }
  for (const line of lines) line.tokens.sort((a, b) => a.left - b.left)
  return lines
}

// The voice words are put on: the first of the first staff.
function firstVoice(score: Score, measure: number): Voice | undefined {
  return score.parts[0]?.staves[0]?.measures[measure]?.voices[0]
}

type Syllable = { text: string; at: number }

// A line of lyrics as the syllables to type under notes: one that a
// hyphen follows ends in one.
function syllablesOf(line: Line): Syllable[] {
  const syllables: Syllable[] = []
  for (const token of line.tokens) {
    const last = syllables.at(-1)
    if (HYPHEN.test(token.text)) {
      if (last && !last.text.endsWith('-')) last.text += '-'
    } else if (!EXTENDER.test(token.text)) {
      syllables.push({ text: token.text, at: (token.left + token.right) / 2 })
    }
  }
  return syllables
}

// The events of a measure's first voice that are sung: those with notes
// that no tie reaches from the note before.
function sungEvents(score: Score, measure: number): number[] {
  const events = firstVoice(score, measure)?.events ?? []
  return events.flatMap((event, index) => {
    const before = events[index - 1]
    const isTiedTo =
      before !== undefined &&
      before.notes.length > 0 &&
      before.notes.every((note) => note.tieToNext)
    return event.notes.length > 0 && !isTiedTo ? [index] : []
  })
}

type Placing = {
  score: Score
  lyricsLeft: number[]
  chordsLeft: number[]
}

function boxAt(boxes: MeasureBox[], x: number, y: number) {
  return boxes.find(
    (box) => x >= box.left && x < box.right && y >= box.top && y < box.bottom,
  )
}

// Puts the lines under a system's first staff under its notes, a verse a
// line. A measure takes a verse when it has a syllable for each sung note.
function placeLyrics(
  placing: Placing,
  lines: Line[],
  boxes: MeasureBox[],
  staff: StaffPlace,
): void {
  lines.forEach((line, index) => {
    const byMeasure = new Map<number, string[]>()
    for (const syllable of syllablesOf(line)) {
      const box = boxAt(boxes, syllable.at, staff.top)
      if (!box) continue
      byMeasure.set(box.measure, [
        ...(byMeasure.get(box.measure) ?? []),
        syllable.text,
      ])
    }
    for (const [measure, syllables] of byMeasure) {
      const events = sungEvents(placing.score, measure)
      if (events.length !== syllables.length) {
        placing.lyricsLeft.push(measure)
        continue
      }
      syllables.forEach((text, place) => {
        const event = events[place]
        if (event === undefined) return
        placing.score = setLyric(
          placing.score,
          { part: 0, staff: 0, measure, voice: 0, event },
          index + 1,
          text,
        )
      })
    }
  })
}

// Puts a chord name over the event of the first voice that starts with
// the note it stands over, when one note is plainly the nearest.
function placeChord(
  placing: Placing,
  chord: Token,
  box: MeasureBox,
  page: PageOfWords,
  firstMeasure: number,
  unit: number,
): void {
  const notes = (page.reading.measures[box.measure - firstMeasure]?.notes ?? [])
    .filter((note) => note.part === 0 && note.staff === 1)
    .flatMap((note) =>
      note.x === undefined
        ? []
        : [{ start: note.start, away: Math.abs(note.x - chord.left) }],
    )
    .toSorted((a, b) => a.away - b.away)
  const [nearest] = notes
  const next = notes.find((note) => note.start !== nearest?.start)
  const voice = firstVoice(placing.score, box.measure)
  const event =
    nearest && voice
      ? eventStarts(voice).indexOf(
          Math.round(nearest.start * TICKS_PER_QUARTER),
        )
      : -1
  const isSure =
    nearest !== undefined &&
    nearest.away <= NEAR * unit &&
    (next === undefined || next.away >= 2 * nearest.away)
  if (!isSure || event < 0 || event >= (voice?.events.length ?? 0)) {
    placing.chordsLeft.push(box.measure)
    return
  }
  placing.score = setChordSymbol(
    placing.score,
    { part: 0, staff: 0, measure: box.measure, voice: 0, event },
    chord.text,
  )
}

// The title is the largest words over the first system, and the composer
// the first line under it that ends at the system's right end.
function titled(
  score: Score,
  words: Word[],
  staff: StaffPlace,
  reporter: Reporter,
): Score {
  const over = words.filter(
    (word) =>
      word.baseline < staff.top &&
      !areAboutSpeed(word.text) &&
      !parseChord(word.text),
  )
  const [title] = over.toSorted((a, b) => b.size - a.size)
  if (!title) return score
  const composer = over
    .filter(
      (word) =>
        word !== title &&
        word.baseline > title.baseline &&
        Math.abs(word.right - staff.right) < 2 * staff.unit,
    )
    .toSorted((a, b) => a.baseline - b.baseline)[0]
  return {
    ...score,
    ...namesThatFit(
      {
        title: title.text.trim(),
        ...(composer && { composer: composer.text.trim() }),
      },
      reporter,
    ),
  }
}

function withTempoWords(score: Score, measure: number, words: string): Score {
  return {
    ...score,
    measures: score.measures.map((meta, index) =>
      index === measure && meta.tempoWords === undefined
        ? { ...meta, tempoWords: words }
        : meta,
    ),
  }
}

function count(what: string, measures: number[]): ImportReportItem[] {
  return measures.length > 0
    ? [
        {
          what,
          outcome: 'dropped',
          count: measures.length,
          firstMeasure: Math.min(...measures),
        },
      ]
    : []
}

// `pages` are the pages the score was read from, and `layout` where its
// measures are on them. Gives the score with the words that could be
// placed, and what to say of the rest in the import report.
export function placeWords(
  score: Score,
  pages: PageOfWords[],
  layout: Layout,
): { score: Score; items: ImportReportItem[] } {
  if (pages.every((page) => (page.words ?? []).length === 0)) {
    const item: ImportReportItem = {
      what: NO_WORDS,
      outcome: 'dropped',
      count: 1,
      firstMeasure: 0,
    }
    return { score, items: [item] }
  }
  const reporter = createReporter()
  const placing: Placing = { score, lyricsLeft: [], chordsLeft: [] }
  // A cover, or another page with no music on it, may come before it.
  const firstWithMusic = pages.find((page) => page.reading.systems.length > 0)
  let firstMeasure = 0
  pages.forEach((page, number) => {
    const words = page.words ?? []
    const boxes = layout.pages[number]?.measures ?? []
    const systems = page.reading.systems
    systems.forEach((staves, index) => {
      const [staff, below] = staves
      if (!staff) return
      const { unit } = staff
      if (page === firstWithMusic && index === 0) {
        placing.score = titled(placing.score, words, staff, reporter)
      }

      const over = words.filter(
        (word) =>
          word.baseline < staff.top && word.baseline >= staff.top - OVER * unit,
      )
      for (const word of over) {
        const box = boxAt(boxes, word.left, staff.top)
        if (!box) continue
        if (areAboutSpeed(word.text) && areTempoWords(word.text.trim())) {
          placing.score = withTempoWords(
            placing.score,
            box.measure,
            word.text.trim(),
          )
          continue
        }
        for (const token of tokensOf(word)) {
          const under = boxAt(boxes, token.left, staff.top)
          if (under && parseChord(token.text)) {
            placeChord(placing, token, under, page, firstMeasure, unit)
          }
        }
      }

      const nextSystem = systems[index + 1]?.[0]
      const end = Math.min(
        below?.top ?? Infinity,
        staff.bottom + UNDER * unit,
        nextSystem ? nextSystem.top - OVER * nextSystem.unit : Infinity,
      )
      const sung = words
        .filter((word) => word.baseline > staff.bottom && word.baseline < end)
        .flatMap(tokensOf)
        .filter((token) => !NOT_SUNG.test(token.text))
      placeLyrics(placing, linesOf(sung, unit), boxes, staff)
    })
    firstMeasure += page.reading.measures.length
  })
  return {
    score: placing.score,
    items: [
      ...reporter.report.items,
      ...count(LYRICS_NOT_PLACED, placing.lyricsLeft),
      ...count(CHORDS_NOT_PLACED, placing.chordsLeft),
    ],
  }
}
