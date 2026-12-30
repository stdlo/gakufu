// The words written at notes, over a staff and under it. A few words keep their
// room among the notes. A line of them, as "Right hand one octave higher", runs
// on over the notes after it, as on a printed page, so that it doesn't force
// them apart. What would then meet stands in rows.

import type { Event, Side } from '@gakufu/core'
import { Element, GhostNote, type RenderContext } from 'vexflow/bravura'
import { SPACE } from './space.ts'
import { struct } from './staveNote.ts'

// How wide words may be to keep their room among the notes.
const KEPT_ROOM = 10 * SPACE

// The least room between two words on one row.
const GAP = 4

// Words start at the middle of their note's head, this far from its left edge.
const HALF_HEAD = 6

// The words at a note, and the invisible note that says where they are and,
// unless they are a line of words, keeps their room.
export type NoteWords = {
  side: Side
  text: string
  keepsRoom: boolean
  note: GhostNote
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

// The words at an event, if it has any.
export function wordsAt(event: Event): NoteWords | undefined {
  const { words: text, wordsBelow } = event
  if (text === undefined) return undefined
  const side = wordsBelow ? 'below' : 'above'
  const width = wordsElement(text, side).getWidth()
  const keepsRoom = width <= KEPT_ROOM
  const room = keepsRoom ? HALF_HEAD + width + GAP : 0
  const note = new GhostNote(struct(event)).setWidth(room)
  return { side, text, keepsRoom, note }
}

// The rows a text takes on a page this wide, broken between words.
function rowsIn(text: string, side: Side, room: number): Element[] {
  const rows: string[] = []
  for (const word of text.split(' ')) {
    const longer = [...rows.slice(-1), word].join(' ')
    const fits = wordsElement(longer, side).getWidth() <= room
    if (rows.length > 0 && fits) rows[rows.length - 1] = longer
    else rows.push(word)
  }
  return rows.map((row) => wordsElement(row, side))
}

// Where words are along a staff, and how many rows they take.
export type Span = { left: number; right: number; rows: number }

// How many rows from the staff each of the words on one side of it stands, for
// none of them to meet, given in the order they are read.
export function levelsOf(words: Span[]): number[] {
  const placed: (Span & { level: number })[] = []
  for (const own of words) {
    const met = placed.filter(
      ({ left, right }) => left < own.right + GAP && own.left < right + GAP,
    )
    let level = 0
    const isTaken = (one: { level: number; rows: number }) =>
      level < one.level + one.rows && one.level < level + own.rows
    for (let taken = met.find(isTaken); taken; taken = met.find(isTaken)) {
      level = taken.level + taken.rows
    }
    placed.push({ ...own, level })
  }
  return placed.map(({ level }) => level)
}

// The left and the right edge of the music on a page.
export type Page = { left: number; right: number }

// One row of words in its place along a staff, and how many rows of words are
// nearer the staff.
export type PlacedWords = { text: Element; x: number; level: number }

// The words on one side of a staff on one system, once its notes have their
// places. They start at their note, or as far before it as keeps them on the
// page.
export function placeWords(
  words: NoteWords[],
  side: Side,
  page: Page,
): PlacedWords[] {
  const found = words
    .filter((one) => one.side === side)
    .map(({ text, note }) => {
      const { glyphPx } = note.checkTickContext().getMetrics()
      return { text, start: note.getAbsoluteX() + glyphPx / 2 }
    })
    .toSorted((a, b) => a.start - b.start)
    .map(({ text, start }) => {
      const rows = rowsIn(text, side, page.right - page.left)
      const width = Math.max(...rows.map((row) => row.getWidth()))
      const left = Math.max(page.left, Math.min(start, page.right - width))
      return { rows, left, right: left + width }
    })
  const levels = levelsOf(
    found.map((one) => ({ ...one, rows: one.rows.length })),
  )
  return found.flatMap(({ rows, left }, index) =>
    rows.map((text, row) => {
      const out = side === 'above' ? rows.length - 1 - row : row
      return { text, x: left, level: (levels[index] ?? 0) + out }
    }),
  )
}

// Draws the words on one side of a staff, given the y of each row of them.
export function drawWords(
  ctx: RenderContext,
  words: PlacedWords[],
  yOf: (level: number) => number,
): void {
  for (const { text, x, level } of words) text.renderText(ctx, x, yOf(level))
}
