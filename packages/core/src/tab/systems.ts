// Finds the tab in a text: the runs of lines that are each a string of dashes
// and fret numbers, and the lines of words around them.

// Thrown when a text is not a tab or a chord sheet that can be read. Its
// message is for the person who pasted it.
export class TabError extends Error {}

// Far past any real tab or chord sheet, so that a text can't hang the app.
const MOST = { characters: 500_000, systems: 1000, columns: 2000 }

const FEWEST_STRINGS = 4
const MOST_STRINGS = 8

export type StringLine = {
  // The string's name, or empty.
  label: string
  // From the first bar or dash on, with dashes for any spaces inside.
  body: string
  // The column of the text the body starts at.
  start: number
  // What is written after the string, such as "x2".
  after: string
}

export type System = {
  // The highest string first, as a tab has them.
  strings: StringLine[]
  // The lines since the system before, blank ones too.
  above: string[]
}

export type TabText = {
  systems: System[]
  // The lines after the last system.
  below: string[]
  // How many systems were left out for having more or fewer strings.
  otherSystems: number
}

// The lines of a text as they are typed, with spaces for tab characters, as a
// text editor shows them. A text too long to be one song is refused before any
// of it is read.
export function typedLines(text: string): string[] {
  if (text.length > MOST.characters) {
    throw new TabError('The text is too long to be one song.')
  }
  return text.split(/\r\n|\r|\n/).map((line) => {
    let typed = ''
    for (const [index, piece] of line.split('\t').entries()) {
      if (index > 0) typed += ' '.repeat(8 - (typed.length % 8))
      typed += piece
    }
    return typed.replaceAll(/[\u00a0\u2002-\u200a]/g, ' ').trimEnd()
  })
}

// A line with plain dashes, bars, sharps, and flats for what a word processor
// or a web page puts in their place, each in the column it was in.
export function withPlainSigns(line: string): string {
  return line
    .replaceAll(/[\u2010-\u2015\u2212\u2500]/g, '-')
    .replaceAll(/[¦│┃]/g, '|')
    .replaceAll('♯', '#')
    .replaceAll('♭', 'b')
}

export function plainLines(text: string): string[] {
  return typedLines(text).map(withPlainSigns)
}

const LABEL = /^\s*([A-Ga-g][#b]?)(?=[\s|:)[-])[:)]?\s*/
const ON_A_STRING = /^[-|:\dhpsbrtvxo~^/\\=<>()[\]{}*.+']+$/i

// Whether some characters without a space are part of a string: mostly
// dashes, frets, and bars, and otherwise only marks a player reads.
function isString(run: string): boolean {
  const plain = run.replaceAll(/[^-\d|]/g, '').length
  return (
    ON_A_STRING.test(run) &&
    run.replaceAll(/[^-]/g, '').length >= 3 &&
    plain * 2 >= run.length
  )
}

function readString(line: string): StringLine | undefined {
  const label = LABEL.exec(line)
  const start = label?.[0].length ?? line.length - line.trimStart().length
  const [first = '', ...rest] = line.slice(start).split(/( +)/)
  if (!isString(first)) return undefined
  let body = first
  while (rest.length > 0) {
    const [gap = '', run = ''] = rest
    if (!isString(run) && !/^\|+$/.test(run)) break
    body += '-'.repeat(gap.length) + run
    rest.splice(0, 2)
  }
  return { label: label?.[1] ?? '', body, start, after: rest.join('').trim() }
}

// Strings one under another as systems. Systems may follow each other with no
// line between, and a named system may have an unnamed line right over or
// under it, such as a bracket over a triplet, that is no string of its own.
function splitRun(run: StringLine[]): StringLine[][] {
  const sizes = Array.from(
    { length: MOST_STRINGS - FEWEST_STRINGS + 1 },
    (_, index) => FEWEST_STRINGS + index,
  )
  const chunks = (size: number) =>
    Array.from({ length: run.length / size }, (_, index) =>
      run.slice(index * size, (index + 1) * size),
    )
  const named = run.filter(({ label }) => label)
  if (named.length === run.length) {
    const period = sizes.find(
      (size) =>
        run.length % size === 0 &&
        run.every(({ label }, index) => label === run[index % size]?.label),
    )
    if (period) return chunks(period)
  } else if (sizes.includes(named.length)) {
    const from = run.findIndex(({ label }) => label)
    const together = run.slice(from, from + named.length)
    if (together.every(({ label }) => label)) return [together]
  }
  if (sizes.includes(run.length)) return [run]
  return run.length % 6 === 0 ? chunks(6) : []
}

// The strings of a system with the highest first and only their frets on them.
// Some tabs number the strings, 1 the highest, and some have the lowest on
// top, which their numbers or names show.
function fromHighest(strings: StringLine[]): StringLine[] {
  const starts = strings.map(({ body }) => body.slice(0, 2)).join('')
  const numbers = strings.map((_, index) => `${index + 1}|`)
  const isNumberedUp = starts === numbers.join('')
  const isNumberedDown = starts === numbers.toReversed().join('')
  if (isNumberedUp || isNumberedDown) {
    const unnumbered = strings.map((string) => ({
      ...string,
      body: string.body.slice(1),
      start: string.start + 1,
    }))
    return isNumberedUp ? unnumbered : unnumbered.toReversed()
  }
  const names = strings.map(({ label }) => label.toUpperCase()).join('')
  return names === 'EADGBE' ? strings.toReversed() : strings
}

// Whether a line is a string of a tab: one with a name, a fret, or a bar line,
// and not dashes alone, which part one thing from another.
export function isStringOfTab(line: string): boolean {
  const string = readString(line)
  return Boolean(string && (string.label || /[\d|]/.test(string.body)))
}

type Line = { text: string; string: StringLine | undefined }

// The systems among some lines, and what is before, between, and after them.
function splitLines(lines: Line[]): (StringLine[] | string)[] {
  const pieces: (StringLine[] | string)[] = []
  let at = 0
  while (at < lines.length) {
    const run: StringLine[] = []
    let next = lines[at]
    while (next?.string) {
      run.push(next.string)
      next = lines[at + run.length]
    }
    const systems = splitRun(run)
    pieces.push(...systems)
    const strings = new Set(systems.flat())
    const others = lines
      .slice(at, at + Math.max(1, run.length))
      .filter(({ string }) => !string || !strings.has(string))
    pieces.push(...others.map(({ text }) => text))
    at += Math.max(1, run.length)
  }
  return pieces
}

// The number of strings most systems have.
function commonestSize(systems: StringLine[][]): number {
  const bySize = [...Map.groupBy(systems, ({ length }) => length)]
  return bySize.reduce(
    (most, [size, those]) =>
      those.length > most.count ? { size, count: those.length } : most,
    { size: 0, count: 0 },
  ).size
}

// Whether there is a blank line after every line, as some pages are copied,
// which would part every line of chords from its words.
export function isDoubleSpaced(lines: string[]): boolean {
  return (
    lines.filter(Boolean).length > 1 &&
    lines.every((line, index) => !line || !lines[index + 1])
  )
}

export function findSystems(text: string): TabText {
  const typed = plainLines(text)
  const written = isDoubleSpaced(typed) ? typed.filter(Boolean) : typed
  const lines = written.map((line): Line => ({
    text: line,
    string: readString(line),
  }))
  const isSystem = (piece: StringLine[] | string) => typeof piece !== 'string'
  let pieces = splitLines(lines)
  // Some have one only between the strings.
  if (!pieces.some(isSystem)) {
    const together = splitLines(lines.filter((line) => line.text))
    if (together.some(isSystem)) pieces = together
  }
  const size = commonestSize(pieces.filter(isSystem))
  const systems: System[] = []
  let words: string[] = []
  let otherSystems = 0
  for (const piece of pieces) {
    if (typeof piece === 'string') words.push(piece)
    else if (piece.length !== size) otherSystems += 1
    else {
      systems.push({ strings: fromHighest(piece), above: words })
      words = []
    }
  }
  if (systems.length > MOST.systems) {
    throw new TabError(
      `The tab is too long: ${systems.length} rows of strings, and ` +
        `${MOST.systems} is the most.`,
    )
  }
  const columns = systems
    .flatMap(({ strings }) => strings)
    .reduce((most, { body }) => Math.max(most, body.length), 0)
  if (columns > MOST.columns) {
    throw new TabError(
      `A line of the tab is too long: ${columns} characters, and ` +
        `${MOST.columns} is the most.`,
    )
  }
  return { systems, below: words, otherSystems }
}

// Whether a text has a tab in it, however little can be made of the rest.
export function holdsTab(text: string): boolean {
  try {
    return findSystems(text).systems.length > 0
  } catch (error) {
    if (error instanceof TabError) return false
    throw error
  }
}
