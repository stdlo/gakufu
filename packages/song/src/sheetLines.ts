// The lines of a song as those of a chord sheet, which `@gakufu/core` guesses
// the measures of, and the rhythm of a strum pattern over them.

import type { Mark, SheetLine } from '@gakufu/core/chordText'
import type { StrumRhythm } from '@gakufu/core/chordTiming'
import { TICKS_PER_QUARTER } from '@gakufu/core'
import { chordRows } from './read/riffs.ts'
import { sectionsPlayed } from './sections.ts'
import {
  SongError,
  type ChordsLine,
  type Line,
  type Section,
  type Song,
  type WordsLine,
} from './song.ts'
import { stepsInQuarter, type Stroke, type StrumPattern } from './strum.ts'
import type { Teller } from './told.ts'

function sheetLine(
  kind: SheetLine['kind'],
  text: string,
  chords?: SheetLine['chords'],
): SheetLine {
  return { kind, text, chords, section: undefined, repeatCounts: 0 }
}

const BAR = /^:?\|[|:.]*$/

// What stands beside the chords, as the marks of a line of them.
function markOf(text: string, column: number): Mark | undefined {
  if (BAR.test(text)) return { kind: 'bar', column, width: text.length }
  if (text === '%') return { kind: 'again', column }
  return text === '.' || text === '/' ? { kind: 'beat', column } : undefined
}

function chordLine(
  chords: { at: number; name: string }[],
  others: { at: number; text: string }[],
): SheetLine {
  const marks = others.map(({ at, text }) => markOf(text, at))
  const named = chords.map(({ at, name }): Mark => ({
    kind: 'chord',
    column: at,
    width: name.length,
    name,
  }))
  const known = marks.filter((mark) => mark !== undefined)
  return sheetLine('chords', '', {
    marks: [...known, ...named].toSorted(
      (one, other) => one.column - other.column,
    ),
    repeatSigns: others.filter(({ text }) => /^:?\|.*:|^:\|/.test(text)).length,
    strays: others.length - known.length,
  })
}

// Letters of a script that is written with no spaces between its words.
const UNSPACED =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}ー]/u

// A line of words with a space before each chord that is inside a run of letters
// with none, so that the words after it are sung to it.
function spaced(line: WordsLine): WordsLine {
  const { text, chords, over = [] } = line
  const cuts = chords
    .map(({ at }) => at)
    .filter(
      (at, index, all) =>
        all.indexOf(at) === index &&
        UNSPACED.test(text.slice(0, at).slice(-1)) &&
        UNSPACED.test(text.slice(at, at + 1)),
    )
  const moved = (at: number) => at + cuts.filter((cut) => cut <= at).length
  const pieces = [0, ...cuts].map((from, index) =>
    text.slice(from, cuts[index]),
  )
  return {
    ...line,
    text: pieces.join(' '),
    chords: chords.map((chord) => ({ ...chord, at: moved(chord.at) })),
    over: over.map((other) => ({ ...other, at: moved(other.at) })),
  }
}

function linesOfWords(line: WordsLine): SheetLine[] {
  const { text, chords, over = [] } = spaced(line)
  const words = sheetLine('words', text)
  if (chords.length === 0) return [words]
  return [chordLine(chords, over), ...(text.trim() ? [words] : [])]
}

// A line of chords as it is typed, with each chord in its place.
function lineOfChords({ text, chords }: ChordsLine): SheetLine {
  const widthBefore = (at: number) =>
    chords
      .filter((chord) => chord.at <= at)
      .reduce((sum, { name }) => sum + name.length, 0)
  const others = Array.from(
    text.matchAll(/\([^()]*\)|:?\|[|:.]*|[^\s|]+/g),
    ({ 0: typed, index }) => ({ at: index + widthBefore(index), text: typed }),
  )
  let before = 0
  const placed = chords.map(({ at, name }) => {
    const chord = { at: at + before, name }
    before += name.length
    return chord
  })
  return chordLine(placed, others)
}

// A line as it is played from first to last, with what it has that is not
// played told.
export function sheetLines(line: Line, { tell }: Teller): SheetLine[] {
  switch (line.kind) {
    case 'words':
    case 'chords': {
      const lines =
        line.kind === 'words' ? linesOfWords(line) : [lineOfChords(line)]
      return Array.from({ length: line.times ?? 1 }, () => lines).flat()
    }
    case 'riff':
      tell('Riffs of tab, each of which can be made a score of its own')
      return chordRows(line.text).map(({ line: row }) => row.read)
    case 'remark':
      tell('Remarks')
      return []
    case 'blank':
      return [sheetLine('blank', '')]
  }
}

// Lines, words, and chords, each as often as it is played. A score that holds
// 10,000 measures has room for less.
const MOST_WRITTEN = 100_000

function sizeOf(line: Line): number {
  if (line.kind === 'blank') return 1
  const words = line.text.match(/\S+/g)?.length ?? 0
  const isPlayed = line.kind === 'words' || line.kind === 'chords'
  return isPlayed
    ? (1 + words + line.chords.length) * (line.times ?? 1)
    : 1 + words
}

// Refuses a song whose repeats would take too long to write out, before any is.
export function checkSize(song: Song): void {
  const sizes = new Map<Section, number>()
  let written = 0
  for (const [index, played] of sectionsPlayed(song).entries()) {
    const { times = 1 } = song.sections[index] ?? {}
    const size =
      sizes.get(played) ??
      played.lines.reduce((sum, line) => sum + sizeOf(line), 0)
    sizes.set(played, size)
    written += size * times
  }
  if (written > MOST_WRITTEN) {
    throw new SongError('With its repeats written out, this is too long.')
  }
}

// A pattern as the steps it is in a rhythm, each stroke as whoever plays or
// writes it has it.
export function rhythmOf<Step extends string>(
  pattern: StrumPattern,
  stepOf: (stroke: Stroke) => Step | 'ringing',
): StrumRhythm<Step> {
  return {
    steps: pattern.strokes.map(stepOf),
    ticks: TICKS_PER_QUARTER / stepsInQuarter(pattern),
  }
}
