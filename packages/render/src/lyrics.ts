// What is drawn around the syllables of sung words: hyphens between them,
// lines after those held over several notes, and the numbers of the verses.

import type { Event, HeldSyllable, VoiceEvent } from '@gakufu/core'
import {
  Element,
  type RenderContext,
  type Stave,
  type StaveNote,
  type TextNote,
} from 'vexflow/bravura'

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
  // Its last row, which a hyphen or a line follows, and its first, which the
  // number of its verse stands before.
  note: TextNote
  first: { note: TextNote; line: number }
  verse: number
  // The staff line its last row sits on.
  line: number
  text: string
  hyphenAfter: boolean
}

export type Sung = Syllable & { stave: Stave }

const FONT = 'TextNote.text'

// Where a centred text note's text starts and ends, which VexFlow works
// out as it draws: around the middle of the note's place in its beat.
function textSpan(note: TextNote): { left: number; right: number } {
  const middle =
    note.getAbsoluteX() + note.checkTickContext().getMetrics().glyphPx / 2
  const half = note.getWidth() / 2
  return { left: middle - half, right: middle + half }
}

// The syllables of each verse, in the order sung.
function byVerse(sung: Sung[]): Sung[][] {
  return [...Map.groupBy(sung, ({ verse }) => verse).values()]
}

// The hyphens of words sung over several notes, each drawn midway
// between its syllable and the next one of the verse. After the last
// syllable of a system it follows its syllable closely.
export function drawHyphens(ctx: RenderContext, sung: Sung[]): void {
  const hyphen = new Element(FONT)
  hyphen.setText('-')
  for (const syllables of byVerse(sung)) {
    syllables.forEach((syllable, index) => {
      if (!syllable.hyphenAfter) return
      const end = textSpan(syllable.note).right
      const next = syllables[index + 1]
      const x = next
        ? (end + textSpan(next.note).left - hyphen.getWidth()) / 2
        : end + 2
      hyphen.renderText(ctx, x, syllable.stave.getYForLine(syllable.line))
    })
  }
}

// Where a system has more than one verse, each one's number before its
// first syllable there. One whose text brings its own number gets no other.
export function drawVerseNumbers(ctx: RenderContext, sung: Sung[]): void {
  if (sung.every(({ verse }) => verse === 1)) return
  for (const [first] of byVerse(sung)) {
    if (!first || /^\d/.test(first.text)) continue
    const number = new Element(FONT)
    number.setText(`${first.verse}.`)
    const x = textSpan(first.first.note).left - number.getWidth() - 5
    ctx.openGroup('verse-number')
    number.renderText(ctx, x, first.stave.getYForLine(first.first.line))
    ctx.closeGroup()
  }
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
// on. `lineOf` is the staff line a verse sits on.
export function drawExtenders(
  ctx: RenderContext,
  voice: SungOver[],
  held: HeldSyllable[],
  lineOf: (verse: number) => number,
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
    const x = syllable
      ? textSpan(syllable.note).right + 2
      : first.stave.getNoteStartX()
    const right =
      leaves || !end?.note
        ? last.stave.getNoteEndX()
        : end.note.getNoteHeadEndX()
    if (right <= x) continue
    const stave = leaves || !end ? last.stave : end.stave
    ctx.openGroup('extender')
    ctx.fillRect(
      x,
      stave.getYForLine(syllable?.line ?? lineOf(verse)),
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
