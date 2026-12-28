// What each line of a chord sheet is: a line of chord names, words with
// chords in brackets among them, words alone, or something about the song.

import { isWrittenAsChord } from '../pitch.ts'
import { sectionIn, type Above, type IsChordName } from '../tab/words.ts'

// What stands on a line of chords, from left to right.
export type Mark =
  | { kind: 'chord'; column: number; name: string }
  | { kind: 'bar' }
  // A "." or "/" between bar lines: a beat on which the chord before it
  // goes on.
  | { kind: 'beat' }
  // A "%": the measure before, played again.
  | { kind: 'again' }

export type ChordLine = {
  marks: Mark[]
  // Bar lines with a colon, which make a repeat.
  repeatSigns: number
  // Words that are no chord's name, and remarks in parentheses.
  strays: number
}

export type SheetLine = {
  // The name of the section the line starts, such as "Verse 1".
  section: string | undefined
  // How many repeat counts, such as "x2", the line has.
  repeatCounts: number
  // The line without its section name and repeat counts, with everything
  // else in the column it was in.
  text: string
  kind: 'blank' | 'remark' | 'directive' | 'chords' | 'inline' | 'words'
  // The chords of a line of the kind "chords".
  chords: ChordLine | undefined
}

const NO_CHORD = /^N\.?C\.?$/i

// Whether some text is a chord symbol to put over the staff: a chord the app
// knows, one written like a chord, such as "Dadd4", or "N.C." for none.
export function isChord(text: string, isChordName: IsChordName): boolean {
  return isChordName(text) || NO_CHORD.test(text) || isWrittenAsChord(text)
}

// A chord in brackets among the words of a line.
const BRACKET = /\[([^\][]*)\]/g

function hasChordInBrackets(text: string, isChordName: IsChordName): boolean {
  return [...text.matchAll(BRACKET)].some(([, inside = '']) =>
    isChord(inside.trim(), isChordName),
  )
}

function blanked(
  text: string,
  pattern: RegExp,
): { text: string; count: number } {
  let count = 0
  const without = text.replaceAll(pattern, (found) => {
    count += 1
    return ' '.repeat(found.length)
  })
  return { text: without, count }
}

const REPEAT_COUNT = /(?<!\S)\(?(?:x\d+|\d+x)\)?(?!\S)/gi

// The section a line starts with, as "[Verse 1]", "Chorus", or "Intro:",
// and how many characters of the line that takes. A chord in brackets is
// no section.
function sectionAtStart(
  text: string,
  isChordName: IsChordName,
): { name: string; length: number } | undefined {
  const [head = '', inside] =
    /^\s*(?:\[([^\][]*)\]|[^:[\]]*:?)/.exec(text) ?? []
  // ChordPro writes a note over the words as "[*Coda]".
  const isNote = inside?.startsWith('*') === true
  if (isNote || (inside !== undefined && isChord(inside.trim(), isChordName))) {
    return undefined
  }
  const name = sectionIn(head)
  return name ? { name, length: head.length } : undefined
}

const BAR = /^:?\|[|:.]*$/
const REMARK = /(?<!\S)\([^()]*\)/g

// The chords of a line that has more names of known chords than other
// words, or undefined for a line of words: "A" and "Am" are words too.
function chordsOf(
  text: string,
  isChordName: IsChordName,
): ChordLine | undefined {
  const remarks = blanked(text, REMARK)
  const line: ChordLine = { marks: [], repeatSigns: 0, strays: remarks.count }
  let known = 0
  let words = 0
  for (const { 0: token, index } of remarks.text.matchAll(
    /:?\|[|:.]*|[^\s|]+/g,
  )) {
    if (BAR.test(token)) {
      line.marks.push({ kind: 'bar' })
      if (token.includes(':')) line.repeatSigns += 1
    } else if (token === '%') line.marks.push({ kind: 'again' })
    else if (token === '.' || token === '/') line.marks.push({ kind: 'beat' })
    else if (isChord(token, isChordName)) {
      line.marks.push({ kind: 'chord', column: index, name: token })
      if (isChordName(token) || NO_CHORD.test(token)) known += 1
    } else if (!/^-+$/.test(token)) words += 1
  }
  line.strays += words
  return known > words ? line : undefined
}

// The chords of a line of chords, each at its column.
export function chordsAbove(line: ChordLine): Above<string>[] {
  return line.marks.flatMap((mark) =>
    mark.kind === 'chord' ? [{ column: mark.column, value: mark.name }] : [],
  )
}

export function readLine(raw: string, isChordName: IsChordName): SheetLine {
  const line: SheetLine = {
    section: undefined,
    repeatCounts: 0,
    text: raw,
    kind: 'blank',
    chords: undefined,
  }
  if (/^\s*#/.test(raw)) return { ...line, kind: 'remark' }
  if (/^\s*\{.*\}\s*$/.test(raw)) return { ...line, kind: 'directive' }
  const counted = blanked(raw, REPEAT_COUNT)
  line.repeatCounts = counted.count
  line.text = counted.text
  const section = sectionAtStart(line.text, isChordName)
  if (section) {
    line.section = section.name
    line.text = ' '.repeat(section.length) + line.text.slice(section.length)
  }
  if (!line.text.trim()) return line
  if (hasChordInBrackets(line.text, isChordName)) {
    return { ...line, kind: 'inline' }
  }
  line.chords = chordsOf(line.text, isChordName)
  return { ...line, kind: line.chords ? 'chords' : 'words' }
}
