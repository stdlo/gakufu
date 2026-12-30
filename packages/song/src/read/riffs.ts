// Which lines of a text are a riff: rows of strings, what is lined up with
// them, and whatever ChordPro's directives say is tab.

import {
  edgeOfTab,
  isStringOfTab,
  splitSigns,
  withPlainSigns,
} from '@gakufu/core/chordText'
import { isKnownChord } from '../chordNames.ts'
import { isCount, typedLine, type TypedLine } from './line.ts'

export type Piece =
  | { kind: 'line'; line: TypedLine }
  | { kind: 'remark'; number: number; text: string }
  | { kind: 'riff'; number: number; text: string }

// From one line to another, which is not in it.
type Range = { from: number; to: number }

// Counts, note lengths, and signs for the hands, as a tab has them over its
// strings or under them: "1 & 2 &", "Q E E", "PM---|", or "let ring".
const HAND_SIGN =
  /^(?:\(?\d{1,2}\)?|x\d{1,2}|\d{1,2}x|and|[&+ea]|[whqest]\.?|[udhpbsr/\\↑↓^v<>~*'._|-]+|p\.?m\.?[-._|]*|let|ring[-._|]*)$/i

function isHandSigns(line: TypedLine): boolean {
  const signs = line.text.match(/\S+/g) ?? []
  return signs.length > 0 && signs.every((sign) => HAND_SIGN.test(sign))
}

// A chord's shape may be typed with dashes too, as "Bm x-2-4-4-3-2".
function isString({ text, read }: TypedLine): boolean {
  return read.kind !== 'shape' && isStringOfTab(withPlainSigns(text))
}

function isDashes({ text }: TypedLine): boolean {
  return /^\s*-{3,}[\s-]*$/.test(withPlainSigns(text))
}

// Whether a line that reads as chords is note lengths or strokes, as "Q E E"
// and "D D U" are: they are signs for the hands, one of which is no chord.
function isLengthsOrStrokes(line: TypedLine): boolean {
  const signs = line.text.match(/[a-z]\S*/gi) ?? []
  return (
    isHandSigns(line) &&
    signs.some((sign) => !isCount(sign) && !isKnownChord(splitSigns(sign).name))
  )
}

// A line of chord names in a riff.
export type ChordRow = {
  // Its number among the riff's lines, from 0, and where it starts in the text.
  index: number
  from: number
  line: TypedLine
}

export function chordRows(riff: string): ChordRow[] {
  let next = 0
  return riff.split('\n').flatMap((text, index) => {
    const from = next
    next += text.length + 1
    const line = typedLine(text, index + 1)
    const isOfChords =
      line.read.kind === 'chords' &&
      !isString(line) &&
      !isDashes(line) &&
      !isLengthsOrStrokes(line)
    return isOfChords ? [{ index, from, line }] : []
  })
}

// The row of strings that starts at a line, or none. One line alone is a string
// only with a fret on it.
function rowAt(lines: TypedLine[], from: number): Range | undefined {
  let to = from
  for (let line = lines[to]; line; line = lines[to]) {
    if (!isString(line) && !isDashes(line)) break
    to += 1
  }
  const row = lines.slice(from, to)
  const isRow =
    row.length > 1
      ? row.some(isString)
      : row.some((line) => isString(line) && /\d/.test(line.text))
  return isRow ? { from, to } : undefined
}

// A row with the lines right over it and under it that belong to it: signs for
// the hands, and over it one line of chords.
function withSigns(lines: TypedLine[], row: Range, least: number): Range {
  let { from, to } = row
  let hasChords = false
  while (from > least) {
    const above = lines[from - 1]
    if (!above || above.read.section !== undefined) break
    const isChords = above.read.kind === 'chords' && !hasChords
    if (!isChords && !isHandSigns(above)) break
    if (above.read.kind === 'chords') hasChords = true
    from -= 1
  }
  for (let below = lines[to]; below; below = lines[to]) {
    if (below.read.kind === 'chords' || !isHandSigns(below)) break
    to += 1
  }
  return { from, to }
}

// The lines between the directives that start and end a tab at a line, or none
// where the tab is never ended.
function tabAt(lines: TypedLine[], start: number): Range | undefined {
  const line = lines[start]
  if (!line || edgeOfTab(line.read) !== 'start') return undefined
  const from = start + 1
  let to = from
  for (let next = lines[to]; next; next = lines[to]) {
    const edge = edgeOfTab(next.read)
    if (edge) return edge === 'end' ? { from, to } : undefined
    to += 1
  }
  return undefined
}

function riffOf(lines: TypedLine[], { from, to }: Range): Piece[] {
  const typed = lines.slice(from, to)
  const first = typed.findIndex(({ text }) => text)
  const last = typed.findLastIndex(({ text }) => text)
  const [start] = typed.slice(first)
  if (first === -1 || !start) return []
  const text = typed.slice(first, last + 1).map((line) => line.text)
  return [{ kind: 'riff', number: start.number, text: text.join('\n') }]
}

// The lines of a text with those of each riff made one piece. Rows of strings
// with no more than a blank line between them are one riff.
export function withRiffs(lines: TypedLine[]): Piece[] {
  const pieces: Piece[] = []
  let done = 0
  let riff: Range | undefined
  const endRiff = () => {
    if (riff) pieces.push(...riffOf(lines, riff))
    riff = undefined
  }
  const pass = (to: number) => {
    for (const line of lines.slice(done, to))
      pieces.push({ kind: 'line', line })
    done = to
  }
  let index = 0
  while (index < lines.length) {
    const tab = tabAt(lines, index)
    const row = tab ?? rowAt(lines, index)
    if (tab) {
      endRiff()
      pass(index)
      pieces.push(...riffOf(lines, tab))
      done = tab.to + 1
      index = done
    } else if (row) {
      const { from, to } = withSigns(lines, row, done)
      const isNext =
        riff !== undefined &&
        (from === done || (from === done + 1 && !lines[done]?.text))
      if (!isNext) {
        endRiff()
        pass(from)
      }
      riff = { from: riff?.from ?? from, to }
      done = to
      index = to
    } else index += 1
  }
  endRiff()
  pass(lines.length)
  return pieces
}
