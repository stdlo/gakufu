// What each line of a chord sheet, or around a tab, is: a line of chord
// names, words with chords in brackets among them, words alone, or something
// about the song.

import {
  chordLineIn,
  chordsInBracket,
  hasChordInBrackets,
  type ChordLine,
} from '../tab/chordLine.ts'
import {
  blanked,
  capoIn,
  isFact,
  sectionIn,
  timeIn,
  type IsChordName,
} from '../tab/words.ts'

export type SheetLine = {
  // The name of the section the line starts, such as "Verse 1".
  section: string | undefined
  // How many repeat counts, such as "x2", the line has.
  repeatCounts: number
  // The line without its section name and repeat counts, with everything
  // else in the column it was in.
  text: string
  kind:
    | 'blank'
    | 'remark'
    | 'directive'
    // It tells of the song, as "Tuning: E A D G B E" does.
    | 'fact'
    // Where the fingers go for a chord, as "Am  x02210".
    | 'shape'
    | 'chords'
    | 'inline'
    | 'words'
  // The chords of a line of the kind "chords".
  chords: ChordLine | undefined
}

// Whether a line is sung or played.
export function isMusic({ kind }: SheetLine): boolean {
  return kind === 'chords' || kind === 'inline' || kind === 'words'
}

// Whether a line has the name of a chord to play.
export function hasChord({ kind, chords }: SheetLine): boolean {
  return (
    kind === 'inline' ||
    chords?.marks.some((mark) => mark.kind === 'chord') === true
  )
}

const REPEAT_COUNT = /(?<!\S)\(?(?:x\d{1,2}|\d{1,2}x)\)?(?!\S)/gi

// The frets of a chord on six strings, "x" for one that is not played, as
// "x02210" or "x-10-12-12-11-10".
const SHAPE =
  /(?<![^\s([:=])(?:[x\d]{6}|[x\d]{1,2}(?:[ ,-][x\d]{1,2}){5})(?![^\s)\],;])/gi

// Whether a line tells of chords' shapes, with no chord on it that has none.
// Six digits may be a number that is sung, so beside other words a shape has
// an "x" in it.
function isAboutShapes(text: string, isChordName: IsChordName): boolean {
  const shapes = [...text.matchAll(SHAPE)]
  if (shapes.length === 0) return false
  const others = blanked(text, SHAPE)
    .text.split(/[\s:=]+/)
    .filter((word) => /[\p{L}\p{N}]/u.test(word) && !/^m(aj|in)or$/i.test(word))
  const names = others.filter(
    (word) => chordsInBracket(word, isChordName).length > 0,
  )
  return (
    names.length <= shapes.length &&
    (names.length === others.length ||
      shapes.some(([shape]) => /x/i.test(shape)))
  )
}

const FACT_NAME =
  /^\s*(?:(?:standard )?tuning|chords(?: used)?|key|capo|time)\b/i

// Whether a line tells of the song with no colon after the name of what it
// tells: "Capo 2" and "Tuning E A D G B E", but not "Time after time".
function isPlainFact(text: string, isChordName: IsChordName): boolean {
  const [name] = FACT_NAME.exec(text) ?? []
  return (
    name !== undefined &&
    (capoIn(text) !== undefined ||
      timeIn(text) !== undefined ||
      chordLineIn(text.slice(name.length), isChordName) !== undefined)
  )
}

// The section a line starts with, as "[Verse 1]", "Chorus", or "Intro:",
// and how many characters of the line that takes. Chords in brackets are no
// section.
function sectionAtStart(
  text: string,
  isChordName: IsChordName,
): { name: string; length: number } | undefined {
  const [head = '', bracket] =
    /^\s*(?:(\[[^\][]*\])|[^:[\]]*:?)/.exec(text) ?? []
  // ChordPro writes a note over the words as "[*Coda]".
  const isNote = bracket?.startsWith('[*') === true
  if (isNote || (bracket && chordsInBracket(bracket, isChordName).length > 0)) {
    return undefined
  }
  const name = sectionIn(head)
  return name ? { name, length: head.length } : undefined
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
  if (isFact(raw) || isPlainFact(raw, isChordName)) {
    return { ...line, kind: 'fact' }
  }
  if (isAboutShapes(raw, isChordName)) return { ...line, kind: 'shape' }
  const counted = blanked(raw, REPEAT_COUNT)
  line.repeatCounts = counted.count
  line.text = counted.text
  const section = sectionAtStart(line.text, isChordName)
  if (section) {
    line.section = section.name
    line.text = ' '.repeat(section.length) + line.text.slice(section.length)
  }
  if (!line.text.trim()) return line
  line.chords = chordLineIn(line.text, isChordName)
  if (line.chords) return { ...line, kind: 'chords' }
  const isInline = hasChordInBrackets(line.text, isChordName)
  return { ...line, kind: isInline ? 'inline' : 'words' }
}
