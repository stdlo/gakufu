// A song's sections as one text to edit, and the text read back. It is written
// as people type a song: chords over the words, a name in brackets over each
// section, tab as it is. A line that would not read back as it was is written
// out in a form that does (`read/explicit.ts`).

import { typedChord } from './chordNames.ts'
import { columnsOf, isEvenlySpaced } from './columns.ts'
import { checkedSong } from './checked.ts'
import { sectionsOf } from './read/body.ts'
import { inBrackets, writtenLine, writtenSection } from './read/explicit.ts'
import { linesOfText } from './read/line.ts'
import { withRiffs } from './read/riffs.ts'
import { orSongError } from './refusals.ts'
import type { ChordsLine, Line, Section, Song, WordsLine } from './song.ts'
import { createTeller, type Told } from './told.ts'

function read(text: string): { sections: Section[]; told: Told[] } {
  const teller = createTeller()
  const pieces = withRiffs(linesOfText(text))
  return { sections: sectionsOf(pieces, teller), told: teller.told }
}

// A song with the sections of an edited text. What the text has that no song
// can have is told of. Throws `SongError` for one that no file can hold.
export function withText(
  song: Song,
  text: string,
): { song: Song; told: Told[] } {
  const { sections, told } = orSongError(() => read(text))
  return { song: checkedSong({ ...song, sections }, song.id), told }
}

// The chords of a line with no words, each put in at its place.
function chordsTyped({ text, chords }: ChordsLine): string {
  let done = 0
  const pieces = chords.map((chord) => {
    const piece = text.slice(done, chord.at) + typedChord(chord)
    done = chord.at
    return piece
  })
  return pieces.join('') + text.slice(done)
}

// The chords of a line and what else stands over its words, each in the column
// of its character, or nothing where two would run together.
function typedOver({ text, chords, over = [] }: WordsLine): string | undefined {
  const { columnOf } = columnsOf(text)
  const marks = [
    ...chords.map((chord) => ({ at: chord.at, typed: typedChord(chord) })),
    ...over.map((other) => ({ at: other.at, typed: other.text })),
  ].toSorted((one, other) => one.at - other.at)
  let line = ''
  for (const { at, typed } of marks) {
    const column = columnOf(at)
    if (line && column <= line.length) return undefined
    line = line.padEnd(column) + typed
  }
  return line
}

function withTimes(typed: string, times: number | undefined): string {
  return times === undefined ? typed : `${typed.trimEnd()}  x${times}`
}

// The ways to write a line, the plainest first. The last always reads back.
function waysToWrite(line: Line): string[] {
  switch (line.kind) {
    case 'blank':
      return ['']
    case 'remark':
      return [`# ${line.text}`]
    case 'riff':
      return [line.text, `{start_of_tab}\n${line.text}\n{end_of_tab}`]
    case 'chords':
      return [withTimes(chordsTyped(line), line.times), writtenLine(line)]
    case 'words': {
      const { text, chords, over, times } = line
      const words = withTimes(text, times)
      if (chords.length === 0 && !over) return [words, writtenLine(line)]
      const above = isEvenlySpaced(text) ? typedOver(line) : undefined
      const inline = withTimes(
        inBrackets(line, (piece) => piece),
        times,
      )
      return [
        ...(above === undefined ? [] : [`${above}\n${words}`]),
        inline,
        writtenLine(line),
      ]
    }
  }
}

// Whether two values of a song are the same, in whatever order their fields
// were set.
function areSame(one: unknown, other: unknown): boolean {
  if (typeof one !== 'object' || typeof other !== 'object') return one === other
  if (one === null || other === null) return one === other
  const fields = Object.entries(one).filter(([, value]) => value !== undefined)
  const others = new Map(
    Object.entries(other).filter(([, value]) => value !== undefined),
  )
  return (
    fields.length === others.size &&
    fields.every(([name, value]) => areSame(value, others.get(name)))
  )
}

// How many lines before a line can change how it is read: a riff before a
// blank line runs on in the one after it.
const LINES_BEFORE = 2

// Lines written one after another, each in the plainest way that reads back
// beside the ones before it.
function writeLines(lines: Line[]): string[] {
  const written: string[] = []
  for (const [index, line] of lines.entries()) {
    const from = Math.max(0, index - LINES_BEFORE)
    const before = written.slice(from)
    // A blank line at the start or the end is none, so it is read with the
    // line after it.
    const first = lines[from]?.kind === 'blank' ? from + 1 : from
    const near = lines.slice(first, index + 1)
    const ways = waysToWrite(line)
    const plainest = ways.find((way) => {
      const { sections } = read([...before, way].join('\n'))
      return sections.length === 1 && areSame(sections[0], { lines: near })
    })
    written.push(plainest ?? ways.at(-1) ?? '')
  }
  return written
}

function headOf(section: Section): string {
  const { name, times } = section
  const plain = withTimes(`[${name}]`, times).replace('  x', ' x')
  const isPlain =
    name !== undefined &&
    areSame(read(plain).sections, [{ ...section, lines: [] }])
  return isPlain ? plain : writtenSection(section)
}

export function songText({ sections }: Pick<Song, 'sections'>): string {
  const pieces = sections.map((section, index) => {
    const isBare =
      index === 0 && section.name === undefined && section.times === undefined
    const lines = writeLines(section.lines)
    return (isBare ? lines : [headOf(section), ...lines]).join('\n')
  })
  return pieces.join('\n\n')
}
