// What is drawn around the syllables of sung words: hyphens between them,
// lines after those held over several notes, and the numbers of the verses.

import type { Event, Score } from '@gakufu/core'
import {
  Element,
  type RenderContext,
  type Stave,
  type StaveNote,
  type TextNote,
} from 'vexflow/bravura'
import { measuresOf, type StaffSlot } from './staff.ts'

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
  note: StaveNote | undefined
  stave: Stave
  syllables: Syllable[]
}

// Whether a slur is under way where these events of a voice start.
function startsInSlur(events: Event[]): boolean {
  const first = events.find(({ slurStart, slurEnd }) => slurStart || slurEnd)
  return first?.slurEnd === true
}

function isTiedOn(event: Event | undefined): boolean {
  return event?.notes.some(({ tieToNext }) => tieToNext) ?? false
}

// For each event of a voice, whether a tie or slur carries it on into the
// next one: notes sung to one syllable are joined so.
function carriesOn(events: Event[]): boolean[] {
  let isInSlur = startsInSlur(events)
  return events.map((event) => {
    if (event.slurEnd) isInSlur = false
    if (event.slurStart) isInSlur = true
    return event.notes.length > 0 && (isInSlur || isTiedOn(event))
  })
}

// The verses whose last syllable is still held where a measure starts, for
// one voice, whose events from there on are given. Only the notes that ties
// and slurs join to that place are looked at.
export function versesHeldInto(
  score: Score,
  slot: StaffSlot,
  voice: number,
  measure: number,
  from: Event[],
): number[] {
  const measures = measuresOf(score, slot)
  let isInSlur = startsInSlur(from)
  const said = new Set<number>()
  const held: number[] = []
  for (let m = measure - 1; m >= 0; m -= 1) {
    for (const event of (
      measures[m]?.voices[voice]?.events ?? []
    ).toReversed()) {
      if (event.notes.length === 0) return held
      if (!isInSlur && !isTiedOn(event)) return held
      for (const { verse, hyphenAfter } of event.lyrics ?? []) {
        if (!said.has(verse) && !hyphenAfter) held.push(verse)
        said.add(verse)
      }
      if (event.slurStart) isInSlur = false
      if (event.slurEnd) isInSlur = true
    }
  }
  return held
}

// The lines after syllables held over several notes, each from its syllable
// to the last of its notes. `held` are the verses held from the system
// before, and `lineOf` is the staff line a verse sits on.
export function drawExtenders(
  ctx: RenderContext,
  voice: SungOver[],
  held: number[],
  lineOf: (verse: number) => number,
): void {
  const carries = carriesOn(voice.map(({ event }) => event))
  const syllableAt = (index: number, verse: number) =>
    voice[index]?.syllables.find((syllable) => syllable.verse === verse)
  const extend = (verse: number, from: number, x: number, line: number) => {
    let last = from
    while (
      (last < 0 || carries[last]) &&
      voice[last + 1]?.event.notes.length &&
      !syllableAt(last + 1, verse)
    ) {
      last += 1
    }
    const end = voice[last]
    if (!end?.note) return
    const leaves = last === voice.length - 1 && carries[last]
    if (last === from && !leaves) return
    const right = leaves ? end.stave.getNoteEndX() : end.note.getNoteHeadEndX()
    if (right <= x) return
    ctx.openGroup('extender')
    ctx.fillRect(x, end.stave.getYForLine(line), right - x, 1)
    ctx.closeGroup()
  }
  const [first] = voice
  if (first) {
    for (const verse of held) {
      extend(verse, -1, first.stave.getNoteStartX(), lineOf(verse))
    }
  }
  voice.forEach(({ syllables }, index) => {
    for (const { verse, hyphenAfter, note, line } of syllables) {
      if (!hyphenAfter) extend(verse, index, textSpan(note).right + 2, line)
    }
  })
}
