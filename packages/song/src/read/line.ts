// One line of a text, or a line of chords and the words under it, as a line of
// a song.

import {
  chordsInBracket,
  plainLine,
  readLine,
  splitSigns,
  typedLines,
  withoutSiteMarks,
  withPlainSigns,
  type SheetLine,
} from '@gakufu/core/chordText'
import {
  chordTyped,
  isChordName,
  isKnownChord,
  mayBeChord,
} from '../chordNames.ts'
import { columnsOf, startsOfCharacters } from '../columns.ts'
import {
  SongError,
  type ChordsLine,
  type PlacedChord,
  type PlacedText,
  type WordsLine,
} from '../song.ts'

export type TypedLine = {
  // Counted from 1.
  number: number
  // As it is typed.
  text: string
  // The same line as a chord sheet's, with plain dashes, sharps, and flats,
  // each in the column it was in.
  read: SheetLine
}

// A line of more names that are not known than names that are reads as words. It
// is read as the chords it has, unless something else is among them too.
function readTyped(text: string): SheetLine {
  const read = readLine(text, isKnownChord)
  if (read.kind !== 'words') return read
  const known = text.replaceAll(/[^\s|]+/g, (typed) => {
    const { name } = splitSigns(typed)
    const isOdd = mayBeChord(name) && !isKnownChord(name)
    return isOdd ? ' '.repeat(typed.length) : typed
  })
  const chords = readLine(known, isKnownChord)
  return chords.kind === 'chords' && chords.chords?.strays === 0 ? chords : read
}

export function typedLine(text: string, number: number): TypedLine {
  return { number, text, read: readTyped(withPlainSigns(text)) }
}

// In characters: longer than any line of a song.
export const LONGEST_LINE = 2000

function plainLinesOf(text: string): string[] {
  return typedLines(withoutSiteMarks(text)).map(plainLine)
}

// The lines of a text, told apart. One with a line that no song has is refused
// before any of it is read, which could take long.
export function linesOfText(text: string): TypedLine[] {
  const lines = plainLinesOf(text)
  const longest = lines.findIndex(({ length }) => length > LONGEST_LINE)
  if (longest !== -1) {
    throw new SongError(`Line ${longest + 1} is too long to be a song’s.`)
  }
  return lines.map((line, index) => typedLine(line, index + 1))
}

// The same with any longer line cut, to tell what a text is that may be no song.
export function linesCut(text: string): TypedLine[] {
  return plainLinesOf(text).map((line, index) =>
    typedLine(line.slice(0, LONGEST_LINE), index + 1),
  )
}

export function hasWord(text: string): boolean {
  return /[\p{L}\p{N}]/u.test(text)
}

const TIMES = /(?<![^\s,–-])\(?(?:[x×] ?(\d{1,2})|(\d{1,2})[x×])\)?$/i

// Whether a word only says how often something is played, as "x2".
export function isCount(word: string): boolean {
  return withoutTimes(word).times !== undefined
}

// A text without the count at its end that says how often it is played, as
// "x2" or "(3x)".
export function withoutTimes(text: string): { text: string; times?: number } {
  const typed = text.trimEnd()
  const [count, after, before] = TIMES.exec(typed) ?? []
  const times = Number(after ?? before)
  if (count === undefined || times < 2) return { text }
  const counted = typed.slice(0, -count.length)
  return { text: counted.replace(/[\s,–-]+$/, ''), times }
}

// A text as long as it takes for its last chord to stand in it or at its end.
function reaching(text: string, places: { at: number }[]): string {
  const last = places.reduce((most, { at }) => Math.max(most, at), 0)
  return text.trimEnd().padEnd(last)
}

// Marks on a text, each at the start of the character it is in.
function onCharacters<T extends { at: number }>(text: string, marks: T[]): T[] {
  const starts = startsOfCharacters(text)
  const startOf = (at: number): number =>
    at <= 0 || at >= text.length || starts.has(at) ? at : startOf(at - 1)
  return marks.map((mark) => ({ ...mark, at: startOf(mark.at) }))
}

export function wordsLine(
  text: string,
  chords: PlacedChord[],
  over: PlacedText[],
  times: number | undefined,
): WordsLine {
  return {
    kind: 'words',
    text: reaching(text, [...chords, ...over]),
    chords: onCharacters(text, chords),
    ...(over.length > 0 && { over: onCharacters(text, over) }),
    ...(times !== undefined && { times }),
  }
}

export function chordsLine(
  text: string,
  chords: PlacedChord[],
  times: number | undefined,
): ChordsLine {
  return {
    kind: 'chords',
    text: reaching(text, chords),
    chords: onCharacters(text, chords),
    ...(times !== undefined && { times }),
  }
}

type TypedChord = { start: number; end: number } & Omit<PlacedChord, 'at'>

// The chords of a line that has nothing else, or little, each with where it is
// typed.
export function chordsTyped({ read }: TypedLine): TypedChord[] {
  return (read.chords?.marks ?? []).flatMap((mark) => {
    if (mark.kind !== 'chord') return []
    const { column: start, width } = mark
    const end = start + width
    return [{ start, end, ...chordTyped(read.text.slice(start, end)) }]
  })
}

// A line of chords with no words under it, from a column on.
export function chordsAlone(line: TypedLine, from: number): ChordsLine {
  const { text, times } = withoutTimes(line.text)
  let between = ''
  let done = from
  const chords = chordsTyped(line).map(({ start, end, ...chord }) => {
    between += text.slice(done, start)
    done = end
    return { at: between.length, ...chord }
  })
  return chordsLine(between + text.slice(done), chords, times)
}

// A line of chords over a line of words, each from a column on. A chord is over
// the character that stands under where it is typed.
export function chordsOverWords(
  line: TypedLine,
  from: number,
  words: string,
  wordsFrom: number,
): WordsLine {
  const above = withoutTimes(line.text)
  const under =
    above.times === undefined ? withoutTimes(words) : { text: words }
  const sung = under.text.slice(wordsFrom)
  const typed = columnsOf(line.text)
  const columns = columnsOf(sung)
  const placeOf = (index: number) =>
    columns.indexAt(Math.max(0, typed.columnOf(index) - wordsFrom))
  const chords = chordsTyped(line)
  const others = [{ start: 0, end: from }, ...chords].reduce(
    (text, { start, end }) =>
      text.slice(0, start) + ' '.repeat(end - start) + text.slice(end),
    above.text,
  )
  return wordsLine(
    sung,
    chords.map(({ start, end: _, ...chord }) => ({
      at: placeOf(start),
      ...chord,
    })),
    Array.from(others.matchAll(/\([^()]*\)|\S+/g), ({ 0: text, index }) => ({
      at: placeOf(index),
      text,
    })),
    above.times ?? under.times,
  )
}

// The names in a bracket, "[Am7]" or "[G C]", or none when it has anything
// else.
function chordsBracketed(bracket: string): Omit<PlacedChord, 'at'>[] {
  const names = chordsInBracket(withPlainSigns(bracket), isKnownChord)
  const [only] = names
  return names.length === 1 && only !== undefined
    ? [chordTyped(withPlainSigns(bracket).replaceAll(/\s/g, ''))]
    : names.map((name) => ({ name }))
}

// The one chord in a bracket that a song's own text has, known or not.
function chordWritten(bracket: string): Omit<PlacedChord, 'at'>[] {
  const chord = chordTyped(bracket)
  return isChordName(chord.name) ? [chord] : []
}

// Whether a bracket has a chord's name that is not known, as "[am]" or "[H7]".
export function isOddChord(bracket: string): boolean {
  const [, name = ''] = /^\[([^\s[\]]+)\]$/.exec(bracket) ?? []
  return mayBeChord(name)
}

// The pieces of a text with chords in brackets: a sign that a backslash says is
// only itself, a bracket, or a run of anything else.
const PIECES = /\\[\\[\]]|\[(?:\\[\\[\]]|[^\][])*\]|[^\\[]+|[\\[]/g

function unescaped(text: string): string {
  return text.replaceAll(/\\([\\[\]])/g, '$1')
}

// A line with its chords in brackets among the words, as "[G]la [D]la", and
// what else is over them as "[*(hold)]". With `escapes` a backslash before a
// bracket makes it one of the words' own.
export function chordsAmongWords(
  text: string,
  escapes: boolean,
): { text: string; chords: PlacedChord[]; over: PlacedText[] } {
  const plain = escapes ? unescaped : (piece: string) => piece
  const chordsIn = escapes ? chordWritten : chordsBracketed
  let words = ''
  const chords: PlacedChord[] = []
  const over: PlacedText[] = []
  for (const [piece] of text.matchAll(PIECES)) {
    const at = words.length
    const named = piece.startsWith('[') ? chordsIn(piece) : []
    if (/^\[\*.*\S.*\]$/.test(piece)) {
      over.push({ at, text: plain(piece.slice(2, -1)).trim() })
    } else if (named.length > 0) {
      chords.push(...named.map((chord) => ({ at, ...chord })))
    } else if (!escapes && isOddChord(piece)) {
      over.push({ at, text: piece.slice(1, -1) })
    } else words += plain(piece)
  }
  return { text: words, chords, over }
}

// A line with its chords in brackets as a line of a song. One with no words is
// a line of chords, and what is written over it stands between them.
export function inlineLine(typed: string): WordsLine | ChordsLine {
  const [, counted, count] = /^(.*)\[\*x([2-9]|[1-9]\d)\]\s*$/.exec(typed) ?? []
  const { text: line, times } =
    counted === undefined
      ? withoutTimes(typed)
      : { text: counted, times: Number(count) }
  const { text, chords, over } = chordsAmongWords(line, false)
  if (hasWord(text)) return wordsLine(text, chords, over, times)
  let between = ''
  let done = 0
  const pieces = [
    ...over.map(({ at, text: written }) => ({ at, written, chord: undefined })),
    ...chords.map((chord) => ({ at: chord.at, written: '', chord })),
  ].toSorted((one, other) => one.at - other.at)
  const placed = pieces.flatMap(({ at, written, chord }) => {
    between += text.slice(done, at) + written
    done = at
    return chord ? [{ ...chord, at: between.length }] : []
  })
  return chordsLine(between + text.slice(done), placed, times)
}
