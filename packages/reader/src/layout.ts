// Where each measure homr read is on the pages it was read from, and how
// sure homr was of it: what the app shows a page beside its score with.

import type { Score } from '@gakufu/core'
import {
  UNSURE,
  type Layout,
  type MeasureBox,
  type PageLayout,
} from '@gakufu/omr-client'

// A staff as homr found it, in the pixels of the page's picture: the box
// around its lines, which are a piano's ten when homr takes its two
// staves for one, how far apart two lines are, and where its bar lines
// cross it.
export type StaffPlace = {
  left: number
  top: number
  right: number
  bottom: number
  unit: number
  bar_lines: number[]
}

export type NoteReading = {
  // The part it is in, from 0, and its staff in the part, from 1.
  part: number
  staff: number
  // When it starts, in quarter notes from the start of its measure.
  start: number
  // Roughly where the note or rest is, in the pixels of the page's
  // picture: where the model looked as it read it.
  x?: number
  y?: number
  // The lowest of the probabilities the model gave the note's length, its
  // pitch, and its accidental.
  probability?: number
}

// What homr says of a page beside the page's MusicXML.
export type PageReading = {
  // The staves of each system, from the top of the page.
  systems: StaffPlace[][]
  // Each measure of the page's MusicXML, in order.
  measures: { new_system: boolean; notes: NoteReading[] }[]
}

export type PageRead = { reading: PageReading; width: number; height: number }

// A measure with a note the model gave this probability or less wants a
// look. On 510 measures of the pages homr was tried with, 58 of them
// misread, 36 of the 47 at 0.8 or below were wrong, and 22 of the 463
// above it. At 0.6 it is 17 of 22, and 41 of 488; at 0.85, 38 of 52, and
// 20 of 458. Nearly every note is given about 0.9, so no line stands
// higher.
const UNSURE_PROBABILITY = 0.8

// A measure that doesn't add up, or that differs from what the page is known to
// have, was misread somewhere, however sure the model was of each note.
const MOST_WHEN_DOUBTED = 0.5

type System = {
  left: number
  top: number
  right: number
  bottom: number
  // How far apart two lines of a staff are.
  unit: number
  // The bar lines between the system's two ends.
  barLines: number[]
}

function systemOf(staves: StaffPlace[]): System | undefined {
  const [first] = staves
  if (!first) return undefined
  // Two bar lines are never this near each other.
  const near = 2 * first.unit
  const left = Math.min(...staves.map((place) => place.left))
  const right = Math.max(...staves.map((place) => place.right))
  // Each staff of a system has the same bar lines, found a little apart.
  const barLines: number[] = []
  const found = staves.flatMap((place) => place.bar_lines)
  for (const x of found.toSorted((a, b) => a - b)) {
    const last = barLines.at(-1)
    const isNew = last === undefined || x - last > near
    const isAnEnd = x - left < near || right - x < near
    if (isNew && !isAnEnd) barLines.push(x)
  }
  return {
    left,
    top: Math.min(...staves.map((place) => place.top)),
    right,
    bottom: Math.max(...staves.map((place) => place.bottom)),
    unit: first.unit,
    barLines,
  }
}

function middle(numbers: number[]): number | undefined {
  return numbers.toSorted((a, b) => a - b)[Math.floor(numbers.length / 2)]
}

// The system a line of measures was read from: the one its notes are in,
// or with no notes to tell by, the one at its place in the page.
function systemAt(
  systems: System[],
  line: PageReading['measures'],
  index: number,
): System | undefined {
  const y = middle(
    line.flatMap((measure) => measure.notes.flatMap((note) => note.y ?? [])),
  )
  if (y === undefined) return systems[index]
  const distance = (system: System) =>
    Math.abs((system.top + system.bottom) / 2 - y)
  return systems.toSorted((a, b) => distance(a) - distance(b))[0]
}

// Where each measure of a line starts and the last one ends. When homr
// found a bar line for each, those. When not, two measures part between
// their notes, at a bar line if one is there, and measures with no notes
// to tell by share the room between the notes on either side of them.
function edgesOf(system: System, line: PageReading['measures']): number[] {
  const { left, right, barLines } = system
  if (barLines.length === line.length - 1) return [left, ...barLines, right]
  const spans = line.map((measure) => {
    const xs = measure.notes.flatMap((note) => note.x ?? [])
    return xs.length > 0
      ? { first: Math.min(...xs), last: Math.max(...xs) }
      : undefined
  })
  const known: (number | undefined)[] = line.map((_, index) => {
    const before = spans[index - 1]?.last
    const after = spans[index]?.first
    if (index === 0) return left
    if (before === undefined || after === undefined || after <= before) {
      return undefined
    }
    const between = (before + after) / 2
    const distance = (x: number) => Math.abs(x - between)
    const lines = barLines.filter((x) => x > before && x < after)
    return lines.toSorted((a, b) => distance(a) - distance(b))[0] ?? between
  })
  known.push(right)

  const edges: number[] = []
  let from = 0
  let last = left
  known.forEach((edge, index) => {
    if (edge === undefined) return
    const unknown = index - from - 1
    if (unknown > 0) {
      const after = Math.max(last, spans[from]?.last ?? last)
      const before = Math.min(edge, spans[index - 1]?.first ?? edge)
      const [start, end] = after < before ? [after, before] : [last, edge]
      for (let place = 1; place <= unknown; place += 1) {
        edges.push(start + ((end - start) * place) / (unknown + 1))
      }
    }
    edges.push(edge)
    from = index
    last = edge
  })
  return edges
}

// From homr's probabilities to how sure the app takes an engine to have
// been, where `UNSURE` or less is shown.
function confidenceOf(
  notes: NoteReading[],
  isDoubted: boolean,
): number | undefined {
  const probabilities = notes.flatMap((note) => note.probability ?? [])
  const lowest =
    probabilities.length > 0 ? Math.min(...probabilities) : undefined
  const sure =
    lowest === undefined
      ? undefined
      : Math.min(1, (lowest * UNSURE) / UNSURE_PROBABILITY)
  if (!isDoubted) return sure
  return Math.min(sure ?? MOST_WHEN_DOUBTED, MOST_WHEN_DOUBTED)
}

function pageLayout(
  page: PageRead,
  firstMeasure: number,
  doubted: ReadonlySet<number>,
): PageLayout {
  const systems = page.reading.systems.flatMap(
    (staves) => systemOf(staves) ?? [],
  )
  // A line of measures is those read from one system.
  const lines: PageReading['measures'][] = []
  for (const measure of page.reading.measures) {
    const line = lines.at(-1)
    if (line && !measure.new_system) line.push(measure)
    else lines.push([measure])
  }
  const measures: MeasureBox[] = []
  let number = firstMeasure
  lines.forEach((line, index) => {
    const system = systemAt(systems, line, index)
    const edges = system && edgesOf(system, line)
    line.forEach((measure, place) => {
      const left = edges?.[place]
      const right = edges?.[place + 1]
      if (system && left !== undefined && right !== undefined) {
        // Notes stand over and under a staff, with their stems.
        const room = 3 * system.unit
        const confidence = confidenceOf(measure.notes, doubted.has(number))
        measures.push({
          measure: number,
          left: Math.round(left),
          top: Math.round(Math.max(0, system.top - room)),
          right: Math.round(right),
          bottom: Math.round(Math.min(page.height, system.bottom + room)),
          ...(confidence !== undefined && {
            confidence: Math.round(confidence * 1000) / 1000,
          }),
        })
      }
      number += 1
    })
  })
  return { width: page.width, height: page.height, measures }
}

// How many measures homr wrote for these pages.
export function measuresIn(pages: PageRead[]): number {
  return pages.reduce((sum, page) => sum + page.reading.measures.length, 0)
}

// The score homr wrote for these pages with each page after the first started
// by its first measure: homr says where the lines of a page start, and joins
// pages as if they were one.
export function withPageStarts(score: Score, pages: PageRead[]): Score {
  const firsts = pages.map((_, page) => measuresIn(pages.slice(0, page)))
  return {
    ...score,
    measures: score.measures.map((meta, index) =>
      index > 0 && firsts.includes(index) ? { ...meta, starts: 'page' } : meta,
    ),
  }
}

// `doubted` is the measures of the score, counted from 0 over all pages, that
// are in doubt whatever homr says of them, as those whose notes don't add up to
// their time signature.
export function layoutOf(
  pages: PageRead[],
  doubted: ReadonlySet<number>,
): Layout {
  let first = 0
  return {
    pages: pages.map((page) => {
      const layout = pageLayout(page, first, doubted)
      first += page.reading.measures.length
      return layout
    }),
  }
}
