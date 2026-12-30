// What is drawn around the syllables of sung words: hyphens between them,
// lines after those held over several notes, and the numbers of the verses.

import type { Event, HeldSyllable, VoiceEvent } from '@gakufu/core'
import {
  Element,
  type RenderContext,
  type Stave,
  type StaveNote,
} from 'vexflow/bravura'
import { drawTextOn, type SpacedText } from './spacedText.ts'

// Words sung under one note are set in rows of about this many letters, so
// that they fit a phone.
const LONGEST_ROW = 15

// Ends a row in the words of a measure that were set in rows to fit it.
export const ROW_BREAK = '\n'

// The rows a lyric is set in, broken between words.
export function lyricRows(text: string, longest = LONGEST_ROW): string[] {
  if (text.includes(ROW_BREAK)) return text.split(ROW_BREAK)
  if (text.length <= longest) return [text]
  return text.split(' ').reduce<string[]>((rows, word) => {
    const last = rows.at(-1)
    if (last === undefined || last.length + 1 + word.length > longest) {
      return [...rows, word]
    }
    return rows.with(-1, `${last} ${word}`)
  }, [])
}

export type Syllable = {
  // Its words, row by row. The number of its verse stands before the first
  // row, and a hyphen or a line follows the last.
  rows: SpacedText[]
  first: SpacedText
  last: SpacedText
  verse: number
  text: string
  hyphenAfter: boolean
}

export type Sung = Syllable & { stave: Stave }

// The staff line that a row of a verse sits on, the first row being 0.
export type LyricLine = (verse: number, row: number) => number

const FONT = 'TextNote.text'

// The syllables of each verse, in the order sung.
function byVerse(sung: Sung[]): Sung[][] {
  return [...Map.groupBy(sung, ({ verse }) => verse).values()]
}

// The hyphens of words sung over several notes, each drawn midway
// between its syllable and the next one of the verse. After the last
// syllable of a system it follows its syllable closely.
function drawHyphens(ctx: RenderContext, sung: Sung[], lineOf: LyricLine) {
  const hyphen = new Element(FONT)
  hyphen.setText('-')
  for (const syllables of byVerse(sung)) {
    syllables.forEach(({ rows, last, verse, hyphenAfter, stave }, index) => {
      if (!hyphenAfter) return
      const box = last.drawnBox()
      const end = box.x + box.w
      const next = syllables[index + 1]
      const x = next
        ? (end + next.last.drawnBox().x - hyphen.getWidth()) / 2
        : end + 2
      const line = lineOf(verse, rows.length - 1)
      hyphen.renderText(ctx, x, stave.getYForLine(line))
    })
  }
}

// Where a system has more than one verse, each one's number before its
// first syllable there. One whose text brings its own number gets no other.
function drawVerseNumbers(ctx: RenderContext, sung: Sung[], lineOf: LyricLine) {
  if (sung.every(({ verse }) => verse === 1)) return
  for (const [first] of byVerse(sung)) {
    if (!first || /^\d/.test(first.text)) continue
    const number = new Element(FONT)
    number.setText(`${first.verse}.`)
    const x = first.first.drawnBox().x - number.getWidth() - 5
    ctx.openGroup('verse-number')
    number.renderText(ctx, x, first.stave.getYForLine(lineOf(first.verse, 0)))
    ctx.closeGroup()
  }
}

// Draws the words sung to one staff across a system, with their hyphens and
// the numbers of their verses.
export function drawSyllables(
  ctx: RenderContext,
  sung: Sung[],
  lineOf: LyricLine,
): void {
  for (const { rows, verse } of sung) {
    rows.forEach((note, row) => drawTextOn(ctx, note, lineOf(verse, row)))
  }
  drawHyphens(ctx, sung, lineOf)
  drawVerseNumbers(ctx, sung, lineOf)
}

// An event of a voice across a system, as far as its lyrics go.
export type SungOver = {
  event: Event
  // Its measure, and which of its voice's events there it is.
  measure: number
  index: number
  note: StaveNote | undefined
  stave: Stave
  syllables: Syllable[]
}

// The lines after the held syllables of a voice, on one system: each from
// its syllable to the last note it sounds on, or from the system's start
// when it is held from the system before, and to its end when it is held
// on.
export function drawExtenders(
  ctx: RenderContext,
  voice: SungOver[],
  held: HeldSyllable[],
  lineOf: LyricLine,
): void {
  const first = voice[0]
  const last = voice.at(-1)
  if (!first || !last) return
  const at = ({ measure, event }: VoiceEvent) =>
    voice.find((sung) => sung.measure === measure && sung.index === event)
  for (const { lyric, from, to } of held) {
    if (lyric.hyphenAfter) continue
    const { verse } = lyric
    const start = at(from)
    const syllable = start?.syllables.find((one) => one.verse === verse)
    // A syllable on this system whose text is not drawn has no line.
    if (start && !syllable) continue
    const end = at(to)
    const leaves = to.measure > last.measure
    if (!leaves && !end?.note) continue
    const box = syllable?.last.drawnBox()
    const x = box ? box.x + box.w + 2 : first.stave.getNoteStartX()
    const right =
      leaves || !end?.note
        ? last.stave.getNoteEndX()
        : end.note.getNoteHeadEndX()
    if (right <= x) continue
    const stave = leaves || !end ? last.stave : end.stave
    ctx.openGroup('extender')
    ctx.fillRect(
      x,
      stave.getYForLine(lineOf(verse, (syllable?.rows.length ?? 1) - 1)),
      right - x,
      1,
    )
    ctx.closeGroup()
  }
}

// What the lines after held syllables are drawn from, given those of each
// staff and voice, as text: the same text is the same lines.
export function heldLinesKey(held: HeldSyllable[][][]): string {
  const lines = held.map((voices) =>
    voices.map((syllables) =>
      syllables
        .filter(({ lyric }) => !lyric.hyphenAfter)
        .map(({ lyric: { verse }, from, to }) => [
          verse,
          from.measure,
          from.event,
          to.measure,
          to.event,
        ]),
    ),
  )
  return JSON.stringify(lines)
}
