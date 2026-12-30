// The measures of a system, and the frets on its strings with how each is
// played.

import type { Reporter } from '../musicxml/report.ts'
import type { StringLine } from './systems.ts'
import {
  readTechniques,
  type StringFret,
  type Techniques,
} from './techniques.ts'

// The frets struck together, at the column of the leftmost digit.
export type Onset = {
  column: number
  // How many columns the widest of its frets takes.
  width: number
  // String 1 is the highest.
  frets: ({ string: number; fret: number } & Techniques)[]
}

export type TabBar = {
  // The index of its system.
  system: number
  // The column of the text it starts at, right after its bar line.
  start: number
  width: number
  // By column, counted from the start of the measure.
  onsets: Onset[]
}

// The strings of one measure, all as long as each other.
type Rows = { start: number; rows: string[] }

const HIGHEST_FRET = 24
// Shorter than this and with nothing on it, what is between two bar lines is
// not a measure.
const SHORTEST_BAR = 3

function padded(rows: string[]): string[] {
  const width = rows.reduce((most, row) => Math.max(most, row.length), 0)
  return rows.map((row) => row.padEnd(width, '-'))
}

// Cuts the strings at their bar lines. When every string has as many
// measures, the first of each go together, even where a string has a dash too
// many. Otherwise a bar line is where at least half of the strings have one.
function cutAtBars(strings: StringLine[]): Rows[] {
  const top = strings[0]?.start ?? 0
  const pieces = strings.map(({ body }) => [...body.matchAll(/[^|]+/g)])
  const count = pieces[0]?.length ?? 0
  if (pieces.every(({ length }) => length === count)) {
    return Array.from({ length: count }, (_, bar) => ({
      start: top + (pieces[0]?.[bar]?.index ?? 0),
      rows: padded(pieces.map((row) => row[bar]?.[0] ?? '')),
    }))
  }
  const bodies = padded(strings.map(({ body }) => body))
  const columns = Array.from(bodies[0] ?? '', (_, column) => column)
  const lines = columns.filter(
    (column) =>
      bodies.filter((body) => body[column] === '|').length * 2 >= bodies.length,
  )
  return [-1, ...lines].map((line, index) => ({
    start: top + line + 1,
    rows: bodies.map((body) =>
      body.slice(line + 1, lines[index]).replaceAll('|', '-'),
    ),
  }))
}

// Takes the dots of a repeat sign off a measure's ends, where they would
// count as columns.
function withoutRepeats({ start, rows }: Rows, onRepeat: () => void): Rows {
  const isDots = (at: number) => {
    const column = rows.map((row) => row.at(at) ?? '')
    return (
      column.some((mark) => /[:*o]/i.test(mark)) &&
      column.every((mark) => /[-:*o]/i.test(mark))
    )
  }
  const from = isDots(0) ? 1 : 0
  const to = isDots(-1) ? -1 : undefined
  if (from) onRepeat()
  if (to) onRepeat()
  return { start: start + from, rows: rows.map((row) => row.slice(from, to)) }
}

type Fret = StringFret & { string: number }

// The frets of a measure. Two digits together are one fret from 10 to 24,
// unless another string has two frets in just those columns. Any other digits
// together are a fret each.
function readFrets(rows: string[], onSplit: () => void): Fret[] {
  const runs = rows.flatMap((row, index) =>
    [...row.matchAll(/\d+/g)].map(({ 0: digits, index: column }) => ({
      string: index + 1,
      column,
      digits,
      canBeOne:
        digits.length === 2 &&
        !digits.startsWith('0') &&
        Number(digits) <= HIGHEST_FRET,
    })),
  )
  const split = new Set(
    runs
      .filter(({ digits, canBeOne }) => digits.length > 1 && !canBeOne)
      .flatMap(({ column, digits }) =>
        Array.from(digits.slice(1), (_, index) => column + index),
      ),
  )
  return runs.flatMap(({ string, column, digits, canBeOne }): Fret[] => {
    if (canBeOne && !split.has(column)) {
      return [{ string, column, width: 2, fret: Number(digits) }]
    }
    if (digits.length > 1) onSplit()
    return Array.from(digits, (digit, index) => ({
      string,
      column: column + index,
      width: 1,
      fret: Number(digit),
    }))
  })
}

// Puts the frets that are struck together in one onset: those in one column,
// and one digit under the second digit of a fret of two.
function groupFrets(frets: Fret[]): Onset[] {
  const byColumn = [...Map.groupBy(frets, ({ column }) => column)].toSorted(
    ([a], [b]) => a - b,
  )
  const onsets: Onset[] = []
  for (const [column, together] of byColumn) {
    const last = onsets.at(-1)
    const width = Math.max(...together.map((fret) => fret.width))
    const isUnderLast =
      last !== undefined && column < last.column + last.width && width === 1
    const onset = isUnderLast ? last : { column, width, frets: [] }
    if (!isUnderLast) onsets.push(onset)
    onset.frets.push(
      ...together.map(({ column: _, width: __, ...fret }) => fret),
    )
  }
  return onsets
}

const MARK_NAMES: Record<string, string> = {
  tr: 'Trills',
  '~': 'Vibrato',
  v: 'Vibrato',
  h: 'Hammer-ons',
  p: 'Pull-offs',
  '/': 'Slides',
  '\\': 'Slides',
  s: 'Slides',
  b: 'Bends',
  '^': 'Bends',
  r: 'Released bends',
  t: 'Taps',
  '<': 'Harmonics, now the plain notes at their frets',
  '[': 'Harmonics, now the plain notes at their frets',
  '(': 'Parentheses around notes, which are now plain notes',
  x: 'Muted strings',
}

function reportMarks(rows: string[], bar: number, reporter: Reporter): void {
  for (const row of rows) {
    for (const [mark] of row.matchAll(/tr|~+|v+|[^-\d)\]>]/gi)) {
      const name =
        MARK_NAMES[mark.toLowerCase()] ??
        MARK_NAMES[mark[0]?.toLowerCase() ?? '']
      reporter.dropped(name ?? 'Other marks on the strings', bar)
    }
  }
}

// The measures of one system, the first of which is measure `first`.
export function readBars(
  strings: StringLine[],
  system: number,
  first: number,
  reporter: Reporter,
): TabBar[] {
  const measures = cutAtBars(strings).filter(
    ({ rows }) =>
      (rows[0]?.length ?? 0) >= SHORTEST_BAR ||
      rows.some((row) => /[\dx]/i.test(row)),
  )
  return measures.map((measure, index) => {
    const bar = first + index
    const { start, rows } = withoutRepeats(measure, () =>
      reporter.dropped('Repeat signs', bar),
    )
    const written = readFrets(rows, () =>
      reporter.changed(
        'Digits with no dash between them, read as one fret each',
        bar,
      ),
    )
    const strings = rows.map((row, index) => {
      const string = index + 1
      const own = written.filter((fret) => fret.string === string)
      const { frets, left } = readTechniques(row, own)
      return { frets: frets.map((fret) => ({ ...fret, string })), left }
    })
    reportMarks(
      strings.map(({ left }) => left),
      bar,
      reporter,
    )
    return {
      system,
      start,
      width: rows[0]?.length ?? 0,
      onsets: groupFrets(strings.flatMap(({ frets }) => frets)),
    }
  })
}
