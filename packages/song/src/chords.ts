// The chords of a song's lines, and other names put in their place: those over
// the words, those over a riff of tab, and those that only look like one.

import { splitSigns } from '@gakufu/core/chordText'
import { looksLikeChord, mayBeChord } from './chordNames.ts'
import { chordsTyped, isCount } from './read/line.ts'
import { chordRows, type ChordRow } from './read/riffs.ts'
import type { Line, PlacedChord, Song } from './song.ts'

// The chords of a line. Those over a riff are at their places in its text.
export function chordsOf(line: Line): PlacedChord[] {
  if (line.kind === 'words' || line.kind === 'chords') return line.chords
  if (line.kind !== 'riff') return []
  return chordRows(line.text).flatMap((row) =>
    chordsTyped(row.line).map(({ start, end: _, ...chord }) => ({
      at: row.from + start,
      ...chord,
    })),
  )
}

// Every chord name of a song once, in the order they come in.
export function chordNames({ sections }: Song): string[] {
  return [
    ...new Set(
      sections.flatMap(({ lines }) =>
        lines.flatMap((line) => chordsOf(line).map(({ name }) => name)),
      ),
    ),
  ]
}

// What is put in the place of a line's names.
export type NewNames = {
  // For a chord, by its name and its number among those of the line.
  chord: (name: string, index: number) => string
  // For a name among them that is no chord's known here, but looks like one.
  odd: (name: string) => string
  // Is given each text that may name a chord and is left as it is.
  left: (text: string) => void
}

// A name in a text, from one index to another.
type NameThere = { start: number; end: number; name: string }

// The same with the name to be put there.
type Swap = NameThere & { to: string }

// The names that only look like a chord's in what stands beside the chords of a
// line, and the texts there that may have one and can't be changed. Words in
// parentheses are a remark, and only names where all of them are.
function oddNamesIn(text: string): { odd: NameThere[]; left: string[] } {
  const odd: NameThere[] = []
  const left: string[] = []
  for (const { 0: typed, index } of text.matchAll(/\([^()]*\)|[^\s|]+/g)) {
    const names = Array.from(typed.matchAll(/\S+/g), (word) => {
      const { before, name } = splitSigns(word[0])
      const start = index + word.index + before.length
      const end = start + name.length
      return { start, end, name: text.slice(start, end) }
    }).filter(({ name }) => name && !isCount(name))
    const mayBeNamed = ({ name }: NameThere) =>
      mayBeChord(name) && (names.length === 1 || !/^am?$/i.test(name))
    if (names.every(({ name }) => looksLikeChord(name))) odd.push(...names)
    else if (names.some(mayBeNamed)) left.push(typed)
  }
  return { odd, left }
}

// Those names of a text with the ones to be put there.
function swapsIn(text: string, names: NewNames): Swap[] {
  const { odd, left } = oddNamesIn(text)
  left.forEach(names.left)
  return odd.map((each) => ({ ...each, to: names.odd(each.name) }))
}

// Whether a line of words is nothing but what may be the names of chords.
function isOfNames(text: string): boolean {
  const words = text.match(/\S+/g) ?? []
  return (
    words.length > 0 && words.every((word) => mayBeChord(splitSigns(word).name))
  )
}

function swapped(text: string, swaps: Swap[]): string {
  let done = 0
  const pieces = swaps.map(({ start, end, to }) => {
    const piece = text.slice(done, start) + to
    done = end
    return piece
  })
  return pieces.join('') + text.slice(done)
}

// The same with what comes after each name kept in its column, as far as the
// spaces there leave room for a longer name.
function swappedInColumns(text: string, swaps: Swap[]): string {
  let line = ''
  let done = 0
  const addUpTo = (end: number) => {
    let over = line.length - done
    line += ' '.repeat(Math.max(0, -over))
    line += text.slice(done, end).replaceAll(/ {2,}/g, (spaces) => {
      const taken = Math.min(Math.max(0, over), spaces.length - 1)
      over -= taken
      return spaces.slice(taken)
    })
  }
  for (const { start, end, to } of swaps) {
    addUpTo(start)
    line += to
    done = end
  }
  addUpTo(text.length)
  return line.trimEnd()
}

// The names over a riff, from left to right.
function swapsInRow(
  { line }: ChordRow,
  names: NewNames,
  chordsBefore: number,
): Swap[] {
  let beside = line.text
  const chords = chordsTyped(line).map(({ start: from, end: to, name }) => {
    const start = from + splitSigns(beside.slice(from, to)).before.length
    beside = beside.slice(0, from) + ' '.repeat(to - from) + beside.slice(to)
    return { start, end: start + name.length, name }
  })
  const { odd, left } = oddNamesIn(beside)
  left.forEach(names.left)
  return [...chords, ...odd]
    .toSorted((one, other) => one.start - other.start)
    .map((each) => {
      const index = chords.findIndex(({ start }) => start === each.start)
      const to =
        index === -1
          ? names.odd(each.name)
          : names.chord(each.name, chordsBefore + index)
      return { ...each, to }
    })
}

function riffWithNames(text: string, names: NewNames): string {
  const lines = text.split('\n')
  let chordsBefore = 0
  for (const row of chordRows(text)) {
    const swaps = swapsInRow(row, names, chordsBefore)
    chordsBefore += chordsTyped(row.line).length
    lines[row.index] = swappedInColumns(row.line.text, swaps)
  }
  return lines.join('\n')
}

// A line with other names for its chords.
export function lineWithNames(line: Line, names: NewNames): Line {
  const named = (chord: PlacedChord, index: number) => ({
    ...chord,
    name: names.chord(chord.name, index),
  })
  switch (line.kind) {
    case 'words': {
      const chords = line.chords.map(named)
      if (chords.length === 0 && isOfNames(line.text)) names.left(line.text)
      const over = line.over?.map(({ at, text }) => ({
        at,
        text: swapped(text, swapsIn(text, names)),
      }))
      return { ...line, chords, ...(over && { over }) }
    }
    case 'chords': {
      const chords = line.chords.map(named)
      const swaps = swapsIn(line.text, names)
      const longerBefore = (at: number) =>
        swaps
          .filter(({ end }) => end <= at)
          .reduce((sum, { name, to }) => sum + to.length - name.length, 0)
      return {
        ...line,
        text: swapped(line.text, swaps),
        chords: chords.map((chord) => ({
          ...chord,
          at: chord.at + longerBefore(chord.at),
        })),
      }
    }
    case 'riff':
      return { ...line, text: riffWithNames(line.text, names) }
    default:
      return line
  }
}

// Whether a song has no chord but over the strings of its riffs: a tab, which
// its words, if any, say nothing of how to play.
export function isTabAlone(song: Song): boolean {
  return !song.sections.some(({ lines }) =>
    lines.some((line) => line.kind !== 'riff' && chordsOf(line).length > 0),
  )
}
