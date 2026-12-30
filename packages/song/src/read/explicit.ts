// The lines a song's text has for what plain typing would not say: words that
// look like a chord, chords that stand closer than their names are wide, or a
// section named as no section is. `text.ts` writes them only where they are
// needed.

import type { ChordsLine, Section, WordsLine } from '../song.ts'
import { chordsAmongWords, chordsLine, wordsLine } from './line.ts'
import { typedChord } from '../chordNames.ts'

type Written =
  | WordsLine
  | ChordsLine
  | ({ kind: 'section' } & Omit<Section, 'lines'>)

const WRITTEN = /^\s*\{(words|chords)(?: x(\d{1,2}))?: ?(.*)\}\s*$/
const SECTION = /^\s*\{section(?: x(\d{1,2}))?(?:: *(.*\S) *)?\}\s*$/

function timesOf(count: string | undefined): number | undefined {
  return Number(count) > 1 ? Number(count) : undefined
}

// A line such as "{words: [G]la \[x]}", "{chords x2: [G] [D]}",
// "{section x2: Bit in the middle}", or "{section}" for one with no name.
export function readWritten(line: string): Written | undefined {
  const section = SECTION.exec(line)
  if (section) {
    const [, count, name] = section
    const times = timesOf(count)
    return {
      kind: 'section',
      ...(name !== undefined && { name }),
      ...(times !== undefined && { times }),
    }
  }
  const [, kind, count, typed] = WRITTEN.exec(line) ?? []
  if (typed === undefined) return undefined
  const { text, chords, over } = chordsAmongWords(typed, true)
  return kind === 'words'
    ? wordsLine(text, chords, over, timesOf(count))
    : chordsLine(text, chords, timesOf(count))
}

function escaped(text: string): string {
  return text.replaceAll(/[\\[\]]/g, '\\$&')
}

type Inline = Pick<WordsLine, 'text' | 'chords' | 'over'>

// A line with its chords in brackets where they stand among the words.
// `ofWords` writes a piece of the words themselves.
export function inBrackets(
  { text, chords, over = [] }: Inline,
  ofWords: (words: string) => string,
): string {
  const placed = [
    ...chords.map((chord) => ({
      at: chord.at,
      bracket: `[${typedChord(chord)}]`,
    })),
    ...over.map(({ at, text: written }) => ({
      at,
      bracket: `[*${ofWords(written)}]`,
    })),
  ].toSorted((one, other) => one.at - other.at)
  let done = 0
  const pieces = placed.map(({ at, bracket }) => {
    const words = ofWords(text.slice(done, at))
    done = at
    return words + bracket
  })
  return pieces.join('') + ofWords(text.slice(done))
}

function countOf(times: number | undefined): string {
  return times === undefined ? '' : ` x${times}`
}

export function writtenLine(line: WordsLine | ChordsLine): string {
  return `{${line.kind}${countOf(line.times)}: ${inBrackets(line, escaped)}}`
}

export function writtenRemark(text: string): string {
  return `# ${text}`
}

export function writtenSection({ name, times }: Section): string {
  return `{section${countOf(times)}${name === undefined ? '' : `: ${name}`}}`
}
