// The words written at notes, over a staff and under it. A few words keep their
// room among the notes. A line of them, as "Right hand one octave higher", runs
// on over the notes after it, as on a printed page, so that it doesn't force
// them apart. What would then meet stands in rows.

import {
  eventStarts,
  type Side,
  type StaffMeasure,
  type Voice,
} from '@gakufu/core'
import { Element, type Note, type RenderContext } from 'vexflow/bravura'
import type { TextRows } from './engrave.ts'
import { SPACE, WORDS_STEP } from './rows.ts'

// How wide words may be to keep their room among the notes.
const KEPT_ROOM = 10 * SPACE

// The least room between two words on one row.
const GAP = 4

// Words start at the middle of their note's head, this far from its left edge.
const HALF_HEAD = 6

// How far a sharp or a flat may push the first note of a measure to the right.
const SIGN_ROOM = 30

// Words at a note: which measure of the system it is in, from 0, which voice,
// and which event.
type WordsRef = { offset: number; voice: number; event: number }

export type PlacedWords = WordsRef & {
  side: Side
  // The text, in as many rows as the page is too narrow for.
  rows: string[]
  // How many rows of words are nearer the staff.
  level: number
}

// Where words may be on their row before the notes have their places: the
// least their left end may be, the most their right end may be, how wide they
// are, and whether they keep their room.
export type Reach = WordsRef & {
  least: number
  most: number
  width: number
  isKept: boolean
}

// The words as they are printed: upright over the staff and in italics under
// it, as expression is.
function wordsElement(text: string, side: Side): Element {
  const element = new Element('TextNote.text')
  if (side === 'below') {
    const { family, size, weight } = element.fontInfo
    element.setFont(family, size, weight, 'italic')
  }
  return element.setText(text)
}

// The room words keep among the notes, which is none for a line of them.
export function roomOfWords(text: string, side: Side): number {
  const width = wordsElement(text, side).getWidth()
  return width > KEPT_ROOM ? 0 : HALF_HEAD + width + GAP
}

// The rows a text takes on a page this wide, broken between words.
function rowsIn(text: string, side: Side, room: number): string[] {
  const rows: string[] = []
  for (const word of text.split(' ')) {
    const longer = [...rows.slice(-1), word].join(' ')
    const fits = wordsElement(longer, side).getWidth() <= room
    if (rows.length > 0 && fits) rows[rows.length - 1] = longer
    else rows.push(word)
  }
  return rows
}

// Whether words may meet those of a note after theirs where both are on one
// row that ends at `edge`. What follows words that keep their room, in the
// same voice and measure, can't meet them unless it is moved back to end on
// the page.
function mayMeet(before: Reach, after: Reach, edge: number): boolean {
  const isApart =
    before.offset === after.offset &&
    before.voice === after.voice &&
    before.isKept &&
    after.most <= edge
  const start = Math.min(after.least, edge - after.width)
  return !isApart && Math.min(edge, before.most) > start
}

// How many rows from the staff each of the words on one side of it stands, for
// none of them to meet, given in the order they are read. `heights` has how
// many rows each takes.
export function levelsOf(
  words: Reach[],
  heights: number[],
  edge: number,
): number[] {
  const levels: number[] = []
  words.forEach((own, index) => {
    const height = heights[index] ?? 1
    const met = words
      .slice(0, index)
      .flatMap((before, at) =>
        mayMeet(before, own, edge)
          ? [{ from: levels[at] ?? 0, count: heights[at] ?? 1 }]
          : [],
      )
    let level = 0
    const isTaken = ({ from, count }: { from: number; count: number }) =>
      level < from + count && from < level + height
    for (let taken = met.find(isTaken); taken; taken = met.find(isTaken)) {
      level = taken.from + taken.count
    }
    levels.push(level)
  })
  return levels
}

export function hasNoteWords({ voices }: StaffMeasure): boolean {
  return voices.some(({ events }) =>
    events.some(({ words }) => words !== undefined),
  )
}

// Where a measure of a system starts and ends, and its first note stands.
export type MeasurePlace = { left: number; notes: number; right: number }

// The words at the notes of a staff on one system.
export function placeWords(
  measures: StaffMeasure[],
  places: MeasurePlace[],
  page: { left: number; right: number },
): PlacedWords[] {
  return (['above', 'below'] as const).flatMap((side) => {
    const found = measures.flatMap(({ voices }, offset) =>
      voices
        .flatMap((voice, index) =>
          wordsIn(voice, side, { offset, voice: index }),
        )
        .toSorted((a, b) => a.tick - b.tick),
    )
    const texts = found.map(({ text }) =>
      rowsIn(text, side, page.right - page.left),
    )
    const reaches = found.map(({ offset, voice, event }, index): Reach => {
      const { left = 0, notes = 0, right = 0 } = places[offset] ?? {}
      const width = Math.max(
        ...(texts[index] ?? []).map((row) =>
          wordsElement(row, side).getWidth(),
        ),
      )
      const isKept = width <= KEPT_ROOM
      const isFirst = event === 0
      const end = (isFirst ? notes + SIGN_ROOM : right) + width + GAP
      return {
        offset,
        voice,
        event,
        least: isFirst ? notes : left,
        most: isKept ? Math.min(right, end) : end,
        width,
        isKept,
      }
    })
    const heights = texts.map((rows) => rows.length)
    const levels = levelsOf(reaches, heights, page.right)
    return reaches.map(({ offset, voice, event }, index) => ({
      offset,
      voice,
      event,
      side,
      rows: texts[index] ?? [],
      level: levels[index] ?? 0,
    }))
  })
}

function wordsIn(
  voice: Voice,
  side: Side,
  place: { offset: number; voice: number },
): (WordsRef & { text: string; tick: number })[] {
  const starts = eventStarts(voice)
  return voice.events.flatMap(({ words, wordsBelow }, event) =>
    words !== undefined && (wordsBelow ? 'below' : 'above') === side
      ? [{ ...place, event, text: words, tick: starts[event] ?? 0 }]
      : [],
  )
}

// How many rows the words of a staff take on each side of it.
export function wordRows(words: PlacedWords[]): Record<Side, number> {
  const count = (side: Side) =>
    Math.max(
      0,
      ...words
        .filter((one) => one.side === side)
        .map(({ level, rows }) => level + rows.length),
    )
  return { above: count('above'), below: count('below') }
}

// Draws words at the note that keeps their room, starting at its left edge or
// as far before it as keeps them on the page.
export function drawWords(
  ctx: RenderContext,
  { side, rows, level }: PlacedWords,
  note: Note,
  staff: { top: number; text: TextRows },
  page: { left: number; right: number },
): void {
  const { glyphPx } = note.checkTickContext().getMetrics()
  const start = note.getAbsoluteX() + glyphPx / 2
  const elements = rows.map((row) => wordsElement(row, side))
  const width = Math.max(...elements.map((element) => element.getWidth()))
  const left = Math.max(page.left, Math.min(start, page.right - width))
  elements.forEach((element, row) => {
    const line =
      side === 'above'
        ? staff.text.wordsAbove - (level + rows.length - 1 - row) * WORDS_STEP
        : staff.text.wordsBelow + (level + row) * WORDS_STEP
    element.renderText(ctx, left, staff.top + line * SPACE)
  })
}
