// Chord names in a line of text: which of its words are chords, and whether
// the line is one of chords or one of words.

import { isWrittenAsChord } from '../pitch.ts'
import { blanked, type Above, type IsChordName } from './words.ts'

// What stands on a line of chords, from left to right, each at its column.
export type Mark =
  // As wide as it is typed, with the signs round its name.
  | { kind: 'chord'; column: number; width: number; name: string }
  | { kind: 'bar'; column: number; width: number }
  // A "." or "/" between bar lines: a beat on which the chord before it
  // goes on.
  | { kind: 'beat'; column: number }
  // A "%": the measure before, played again.
  | { kind: 'again'; column: number }

export type ChordLine = {
  marks: Mark[]
  // Bar lines with a colon, which make a repeat.
  repeatSigns: number
  // Words that are no chord's name, and remarks in parentheses.
  strays: number
}

// Longer than any chord's name.
const LONGEST_NAME = 24
const NO_CHORD = /^N\.?C\.?$/i

// Whether a name says that no chord is played.
export function isNoChord(name: string): boolean {
  return NO_CHORD.test(name)
}

// A chord's name apart from the signs players write around it: brackets, a
// comma, an asterisk for a note at the foot of the page, or an arrow for a
// strum. Its bass is a capital, though many write "D/f#".
export function splitSigns(token: string): {
  before: string
  name: string
  after: string
} {
  const [before = ''] = /^[[(]*/.exec(token) ?? []
  const inside = token.slice(before.length)
  const signs = inside.includes('(')
    ? /(?:[\],;*~↑↓]|\.{2,})+$/
    : /(?:[\]),;*~↑↓]|\.{2,})+$/
  const [after = ''] = signs.exec(inside) ?? []
  const name = inside
    .slice(0, inside.length - after.length)
    .replace(
      /\/([a-g])(?=[#b]?$)/,
      (_, step: string) => `/${step.toUpperCase()}`,
    )
  return { before, name, after }
}

// The chord a word names, known or not. It is sure when it can be nothing
// but a chord: "Go" and "Do" are words more often than diminished chords,
// and "Bob" and "Emma" have only letters that chord names are made of.
function readName(
  token: string,
  isChordName: IsChordName,
): { name: string; isSure: boolean } | undefined {
  if (token.length > LONGEST_NAME) return undefined
  const { name } = splitSigns(token)
  if (isNoChord(name)) return { name, isSure: true }
  if (isChordName(name)) return { name, isSure: !/^[A-G]o$/.test(name) }
  if (!isWrittenAsChord(name)) return undefined
  return { name, isSure: /[\d#+°øΔ]/.test(name) }
}

type Named = { name: string; column: number; width: number; isSure: boolean }

// The chords of one word of a line, which may be several, as "G-D-Em-C" is.
function readNames(
  token: string,
  column: number,
  isChordName: IsChordName,
): Named[] {
  const whole = readName(token, isChordName)
  if (whole) return [{ ...whole, column, width: token.length }]
  const pieces = [...token.matchAll(/[^-,]+/g)].map(({ 0: piece, index }) => ({
    piece,
    column: column + index,
  }))
  const names = pieces.flatMap((each) => {
    const read = readName(each.piece, isChordName)
    return read?.isSure
      ? [{ ...read, column: each.column, width: each.piece.length }]
      : []
  })
  return names.length > 1 && names.length === pieces.length ? names : []
}

function hasWord(text: string): boolean {
  return /[\p{L}\p{N}]/u.test(text)
}

// The chords in a bracket, such as "[Am7]" or "[G C G D]", or none when it
// holds anything else.
export function chordsInBracket(
  bracket: string,
  isChordName: IsChordName,
): string[] {
  const words = bracket.split(/[\s|]+/).filter(hasWord)
  const names = words.map((word) => {
    const [first, ...others] = readNames(word, 0, isChordName)
    const isKnown = first && (first.isSure || isChordName(first.name))
    return isKnown ? [first, ...others].map(({ name }) => name) : []
  })
  return names.every(({ length }) => length > 0) ? names.flat() : []
}

const BRACKET = /\[[^\][]*\]/g

// Whether a line has chords in brackets.
export function hasChordInBrackets(
  text: string,
  isChordName: IsChordName,
): boolean {
  return [...text.matchAll(BRACKET)].some(
    ([bracket]) => chordsInBracket(bracket, isChordName).length > 0,
  )
}

// A bar line, single or double, or one that makes a repeat.
export const BAR_LINE = /:?\|[|:.]*/

// Words in parentheses beside the chords. Those a bracket touches are sung to
// the chord in it: "(oh)[G]".
const REMARK = /(?<!\S)\([^()]*\)(?!\[)/g
const TOKEN = /:?\|[|:.]*|\[?[^\s|[\]]+\]?/g

// The chords of a line that has more of them than other words, or undefined
// for a line of words: "A" and "Am" are words too. A name that may be a
// word is a chord only beside one that can't be. Where chords are in
// brackets, the line has nothing else, or its words are what is sung.
export function chordLineIn(
  text: string,
  isChordName: IsChordName,
): ChordLine | undefined {
  const holdsChords = (bracket: string) =>
    chordsInBracket(bracket, isChordName).length > 0
  const isRemark = (found: string) =>
    !holdsChords(found) && !hasChordInBrackets(found, isChordName)
  const remarks = blanked(text, REMARK, isRemark)
  if (hasChordInBrackets(remarks.text, isChordName)) {
    const outside = blanked(remarks.text, BRACKET, holdsChords)
    if (hasWord(outside.text)) return undefined
  }
  const marks: Mark[] = []
  const unsure = new Set<Mark>()
  let repeatSigns = 0
  let words = 0
  for (const { 0: token, index: column } of remarks.text.matchAll(TOKEN)) {
    if (/^:?\|/.test(token)) {
      marks.push({ kind: 'bar', column, width: token.length })
      if (token.includes(':')) repeatSigns += 1
    } else if (token === '%') marks.push({ kind: 'again', column })
    else if (token === '.' || token === '/') {
      marks.push({ kind: 'beat', column })
    } else if (hasWord(token)) {
      const names = readNames(token, column, isChordName)
      if (names.length === 0) words += 1
      for (const { name, column: at, width, isSure } of names) {
        const mark: Mark = { kind: 'chord', column: at, width, name }
        marks.push(mark)
        if (!isSure) unsure.add(mark)
      }
    }
  }
  const isBesideChord = marks.some(
    (mark) =>
      mark.kind === 'chord' && !unsure.has(mark) && !/^Am?$/.test(mark.name),
  )
  const kept = isBesideChord ? marks : marks.filter((mark) => !unsure.has(mark))
  words += marks.length - kept.length
  const chords = kept.filter(({ kind }) => kind === 'chord').length
  // Measures that all go on with the chord before them, as "| / / | % |".
  const isGoingOn =
    chords === 0 &&
    words === 0 &&
    kept.some(({ kind }) => kind === 'bar') &&
    kept.some(({ kind }) => kind !== 'bar')
  return chords > words || isGoingOn
    ? { marks: kept, repeatSigns, strays: words + remarks.count }
    : undefined
}

// The chords of a line of chords, each at its column.
export function chordsAbove(line: ChordLine): Above<string>[] {
  return line.marks.flatMap((mark) =>
    mark.kind === 'chord' ? [{ column: mark.column, value: mark.name }] : [],
  )
}
