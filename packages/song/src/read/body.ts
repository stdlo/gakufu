// The sections of a song from the lines of its text.

import {
  directiveIn,
  hasChord,
  sectionIn,
  sectionOf,
} from '@gakufu/core/chordText'
import type { Line, Section } from '../song.ts'
import type { Teller } from '../told.ts'
import { readWritten } from './explicit.ts'
import {
  chordsAlone,
  chordsAmongWords,
  chordsOverWords,
  hasWord,
  inlineLine,
  isOddChord,
  withoutTimes,
  wordsLine,
  type TypedLine,
} from './line.ts'
import type { Piece } from './riffs.ts'

type Head = {
  name: string
  times?: number
  // What else is said beside the name, as "(softly)".
  remark?: string
  // The column that the rest of the line starts at, or none where there is no
  // more of it.
  rest?: number
}

// What is in parentheses beside a name and is all there is.
const REMARK_ALONE = /^[\]):\s]*(\([^()]*[^()\s][^()]*\))\s*$/

function headNamed(named: string, times?: number): Head | undefined {
  const { text: name, times: within } = withoutTimes(named)
  const played = times ?? within
  return name.trim()
    ? { name: name.trim(), ...(played && { times: played }) }
    : undefined
}

// The name of the section a line starts and what stands beside it. A bracket
// before words is one of their own, unless it names what a section is called.
function headOf({ text, read }: TypedLine): Head | undefined {
  if (read.section === undefined) return undefined
  const { section } = read
  const after = text.slice(text.indexOf(section) + section.length)
  const { text: beside, times } = withoutTimes(after)
  const [, remark] = REMARK_ALONE.exec(beside) ?? []
  if (!read.text.trim() || remark !== undefined) {
    const head = headNamed(section, times)
    return head && { ...head, ...(remark && { remark }) }
  }
  const rest = read.text.length - read.text.trimStart().length
  const isOfWords =
    after.startsWith(']') &&
    (isOddChord(`[${section}]`) ||
      (read.kind === 'words' && sectionIn(section) === undefined))
  const head = isOfWords ? undefined : headNamed(section)
  return head && { ...head, rest }
}

// The sections that ChordPro starts by a name of their own, as
// "{start_of_intro}", beside those that core knows.
function sectionStarted(name: string, value: string): string | undefined {
  const [, kind = ''] = /^start_of_(\w+)$/.exec(name) ?? []
  if (!kind || /^(?:tab|grid|abc|ly|svg|textblock)$/.test(kind))
    return undefined
  return value || kind.slice(0, 1).toUpperCase() + kind.slice(1)
}

const COMMENT = /^(?:c|ci|cb|comment(?:_italic|_box)?|highlight)$/
const SECTION_END = /^(?:end_of_\w+|eo[cvbg])$/
// What starts or ends a tab or a grid, whose lines say so themselves.
const SILENT = /^(?:start_of_(?:tab|grid)|so[tg]|end_of_tab|eot)$/

type Builder = {
  open: (head: Partial<Omit<Head, 'rest'>>) => void
  // Ends the section, so that what comes next is in another.
  close: () => void
  add: (line: Line) => void
  sections: Section[]
}

function createBuilder(): Builder {
  const sections: Section[] = []
  let current: Section | undefined
  const add = (line: Line) => {
    if (!current) {
      if (line.kind === 'blank') return
      current = { lines: [] }
      sections.push(current)
    }
    const last = current.lines.at(-1)
    const isSpare = line.kind === 'blank' && (!last || last.kind === 'blank')
    if (!isSpare) current.lines.push(line)
  }
  return {
    sections,
    add,
    open({ name, times, remark }) {
      current = {
        ...(name !== undefined && { name }),
        ...(times !== undefined && { times }),
        lines: [],
      }
      sections.push(current)
      if (remark !== undefined) add({ kind: 'remark', text: remark })
    },
    close() {
      current = undefined
    },
  }
}

function addDirective(
  line: TypedLine,
  { open, close, add }: Builder,
  { tell }: Teller,
): void {
  const { name, value } = directiveIn(line.text)
  const section = sectionOf(line.read) ?? sectionStarted(name, value)
  const head = section === undefined ? undefined : headNamed(section)
  if (head) {
    open(head)
    // The chorus again, whose lines are not written out.
    if (name === 'chorus') close()
  } else if (COMMENT.test(name)) {
    if (value) add({ kind: 'remark', text: value })
  } else if (SECTION_END.test(name)) close()
  else if (!SILENT.test(name)) {
    tell(`“${line.text.trim()}”, which a song has no place for`, line.number)
  }
}

// Whether a line has chords in brackets among words, or something over them. A
// line of nothing but words in parentheses, "[G](la la)", is one too.
function isInline(line: TypedLine, from: number): boolean {
  const { kind } = line.read
  if (kind === 'inline') return true
  const { text, chords, over } = chordsAmongWords(line.text.slice(from), false)
  return kind === 'chords'
    ? chords.length > 0 && hasWord(text)
    : kind === 'words' && over.length > 0
}

// The words that a line of chords is typed over, or none where the line under
// it is no words, only names a section, or is of another one.
function wordsUnder(
  line: TypedLine,
  under: TypedLine | undefined,
): { words: TypedLine; head: Head | undefined } | undefined {
  if (line.read.kind !== 'chords' || !hasChord(line.read)) return undefined
  if (under?.read.kind !== 'words' || !hasWord(under.text)) return undefined
  const head = headOf(under)
  const isApart = head && (head.rest === undefined || headOf(line))
  return isApart ? undefined : { words: under, head }
}

// Adds a line that is no directive, with the line under it where that is the
// words the chords are over, and says whether it took both.
function addTyped(
  line: TypedLine,
  under: TypedLine | undefined,
  { open, add }: Builder,
): boolean {
  const { read, text } = line
  const head = headOf(line)
  if (head) open(head)
  if (head && head.rest === undefined) return false
  const from = head?.rest ?? 0
  const below = wordsUnder(line, under)
  if (below) {
    const { words } = below
    if (below.head) open(below.head)
    const indent = words.text.length - words.text.trimStart().length
    const wordsFrom = below.head?.rest ?? Math.min(from, indent)
    add(chordsOverWords(line, from, words.text, wordsFrom))
    return true
  }
  if (isInline(line, from)) add(inlineLine(text.slice(from)))
  else if (read.kind === 'chords') add(chordsAlone(line, from))
  else if (read.kind === 'words' && hasWord(text)) {
    const { text: words, times } = withoutTimes(text.slice(from))
    add(wordsLine(words, [], [], times))
  } else {
    const remark = text.replace(/^\s*#/, '').trim()
    if (remark) add({ kind: 'remark', text: remark })
    else if (!text.trim()) add({ kind: 'blank' })
  }
  return false
}

function withoutBlankEnd({ lines, ...section }: Section): Section {
  const isSpaced = lines.at(-1)?.kind === 'blank'
  return { ...section, lines: isSpaced ? lines.slice(0, -1) : lines }
}

export function sectionsOf(pieces: Piece[], teller: Teller): Section[] {
  const builder = createBuilder()
  let isTaken = false
  for (const [index, piece] of pieces.entries()) {
    if (isTaken) {
      isTaken = false
      continue
    }
    if (piece.kind !== 'line') {
      builder.add({ kind: piece.kind, text: piece.text })
      continue
    }
    const { line } = piece
    const written = readWritten(line.text)
    if (written?.kind === 'section') builder.open(written)
    else if (written) builder.add(written)
    else if (line.read.kind === 'directive') {
      addDirective(line, builder, teller)
    } else {
      const next = pieces[index + 1]
      const under = next?.kind === 'line' ? next.line : undefined
      isTaken = addTyped(line, under, builder)
    }
  }
  return builder.sections
    .map(withoutBlankEnd)
    .filter(({ name, lines }) => name !== undefined || lines.length > 0)
}
