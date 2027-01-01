// What a song is held to, whoever made it: a file, a text, or a page. The
// limits are far past any real song, and keep one from hanging the app. The
// song is built anew, so that nothing goes along that was not looked at.

import {
  edgeOfTab,
  isObject,
  isOneOf,
  isText,
  isWithin,
  plainLine,
  STANDARD_GUITAR_TUNING,
  typedLines,
  type KeySignature,
  type TimeSignature,
} from '@gakufu/core/chordText'
import {
  chordTyped,
  isChordName,
  looksLikeChord,
  typedChord,
} from './chordNames.ts'
import { startsOfCharacters } from './columns.ts'
import { writtenLine, writtenRemark } from './read/explicit.ts'
import { chordsLine, LONGEST_LINE, typedLine, wordsLine } from './read/line.ts'
import { sectionsPlayed } from './sections.ts'
import {
  SongError,
  versionFor,
  type ChordShape,
  type ChordsLine,
  type Line,
  type PlacedChord,
  type PlacedText,
  type Section,
  type Song,
  type Unmoved,
  type WordsLine,
} from './song.ts'
import { DIVISIONS, STROKES, type Stroke, type StrumPattern } from './strum.ts'

export const LEAST = {
  // In seconds.
  duration: 10,
  tempo: 1,
}

export const MOST = {
  sections: 1000,
  linesInSong: 20_000,
  // Of chords, and of what else stands over a line of words.
  marks: 500,
  times: 99,
  tempo: 1000,
  duration: 3 * 60 * 60,
  capo: 24,
  beats: 64,
  strums: 50,
  steps: 200,
  code: 999,
  shapes: 500,
  strings: 12,
  fret: 36,
  midi: 127,
  // More than the largest file has room for.
  names: 1_000_000,
  // Of the sections that are only named again, whose lines are drawn again at
  // each: in characters of the file.
  drawnAgain: 500_000,
}

// In characters.
const LONGEST = { title: 1000, name: 200, riff: 50_000 }

function refuse(what: string): never {
  throw new SongError(`This song can’t be kept: ${what}.`)
}

function whole(
  value: unknown,
  least: number,
  most: number,
  what: string,
): number {
  if (isWithin(value, least, most)) return value
  return refuse(`${what} is not from ${least} to ${most}`)
}

function listOf<T>(
  value: unknown,
  most: number,
  what: string,
  read: (item: unknown) => T,
): T[] {
  if (!Array.isArray(value)) return refuse(`it has no list of ${what}`)
  if (value.length > most) {
    return refuse(`it has over ${most} ${what}`)
  }
  return value.map(read)
}

function optional<T>(
  value: unknown,
  read: (given: unknown) => T,
): T | undefined {
  return value === undefined ? undefined : read(value)
}

// A title or a name, on one line.
function nameOf(value: unknown, longest: number, what: string): string {
  if (typeof value !== 'string') return refuse(`${what} is no text`)
  const name = plainLine(value).trim()
  if (name.length > longest) return refuse(`${what} is too long`)
  return name
}

// A line as `typedLines` gives it. Places are counted in it, so it is taken as
// it is or not at all.
function typedText(value: unknown, what: string): string {
  if (typeof value !== 'string') return refuse(`${what} is no text`)
  if (!isText(value, LONGEST_LINE)) return refuse(`${what} is too long`)
  const [line] = typedLines(`${value}.`)
  if (plainLine(value) !== value || line !== `${value}.`) {
    return refuse(`${what} has signs that no line has`)
  }
  return value
}

// Marks of a line from left to right, each at the start of a character of it
// or at its end.
function marksOf<T extends { at: number }>(
  value: unknown,
  text: string,
  what: string,
  read: (mark: Record<string, unknown>, at: number) => T,
): T[] {
  const starts = startsOfCharacters(text)
  let before = 0
  return listOf(value, MOST.marks, what, (mark) => {
    if (!isObject(mark)) return refuse(`one of its ${what} is damaged`)
    const at = whole(mark.at, before, text.length, `the place of ${what}`)
    if (!starts.has(at)) return refuse(`one of its ${what} is out of place`)
    before = at
    return read(mark, at)
  })
}

function chordOf(mark: Record<string, unknown>, at: number): PlacedChord {
  const { name, before = '', after = '' } = mark
  if (typeof name !== 'string' || !isChordName(name)) {
    return refuse('one of its chords has no chord’s name')
  }
  if (!isText(before, LONGEST.name) || !isText(after, LONGEST.name)) {
    return refuse('one of its chords is damaged')
  }
  const chord = {
    at,
    name,
    ...(before && { before }),
    ...(after && { after }),
  }
  const typed = chordTyped(typedChord(chord))
  const isWhole =
    typed.name === name &&
    (typed.before ?? '') === before &&
    (typed.after ?? '') === after
  return isWhole ? chord : refuse('one of its chords is damaged')
}

function overOf(mark: Record<string, unknown>, at: number): PlacedText {
  const text = typedText(mark.text, 'what is over a line').trim()
  return text ? { at, text } : refuse('a mark over its words is empty')
}

function riffText(value: unknown): string {
  if (typeof value !== 'string') return refuse('a riff is no text')
  if (value.length > LONGEST.riff) return refuse('a riff is too long')
  const lines = value.split('\n')
  for (const [index, line] of lines.entries()) {
    typedText(line, 'a line of a riff')
    if (edgeOfTab(typedLine(line, index).read)) {
      return refuse('a riff has a line that ends it')
    }
  }
  if (!lines[0]?.trim() || !lines.at(-1)?.trim()) {
    return refuse('a riff starts or ends empty')
  }
  return lines.map((line) => line.trimEnd()).join('\n')
}

function timesOf(value: unknown): number | undefined {
  const times = optional(value, (given) =>
    whole(given, 1, MOST.times, 'a count of repeats'),
  )
  return times === 1 ? undefined : times
}

// A line that can be written in the song's text, where every line can be edited.
function writable<T extends WordsLine | ChordsLine>(line: T): T {
  return writtenLine(line).length <= LONGEST_LINE
    ? line
    : refuse('a line is too long with its chords')
}

function lineOf(value: unknown): Line {
  if (!isObject(value)) return refuse('a line is damaged')
  switch (value.kind) {
    case 'words': {
      const text = typedText(value.text, 'a line')
      const chords = marksOf(value.chords, text, 'chords', chordOf)
      const over = optional(value.over, (given) =>
        marksOf(given, text, 'marks over words', overOf),
      )
      return writable(wordsLine(text, chords, over ?? [], timesOf(value.times)))
    }
    case 'chords': {
      const text = typedText(value.text, 'a line')
      const chords = marksOf(value.chords, text, 'chords', chordOf)
      return writable(chordsLine(text, chords, timesOf(value.times)))
    }
    case 'riff':
      return { kind: 'riff', text: riffText(value.text) }
    case 'remark': {
      const text = typedText(value.text, 'a remark').trim()
      if (writtenRemark(text).length > LONGEST_LINE) {
        return refuse('a remark is too long')
      }
      return text ? { kind: 'remark', text } : refuse('a remark is empty')
    }
    case 'blank':
      return { kind: 'blank' }
    default:
      return refuse('it has a line of an unknown kind')
  }
}

function sectionOf(value: unknown): Section {
  if (!isObject(value)) return refuse('a section is damaged')
  const name = optional(value.name, (given) =>
    nameOf(given, LONGEST.name, 'the name of a section'),
  )
  const times = timesOf(value.times)
  const lines = listOf(
    value.lines,
    MOST.linesInSong,
    'lines in a section',
    lineOf,
  )
  // Blank lines stand between others, one at a time.
  const spaced = lines.filter(
    ({ kind }, index) =>
      kind !== 'blank' ||
      (index > 0 &&
        lines[index - 1]?.kind !== 'blank' &&
        lines.slice(index).some((line) => line.kind !== 'blank')),
  )
  if (!name && spaced.length === 0) {
    return refuse('a section has no name and no lines')
  }
  return {
    ...(name && { name }),
    ...(times !== undefined && { times }),
    lines: spaced,
  }
}

function strokeOf(value: unknown): Stroke {
  if (isOneOf(value, STROKES)) return value
  if (!isObject(value)) return refuse('a stroke of its strum is unknown')
  return { code: whole(value.code, 0, MOST.code, 'the number of a stroke') }
}

function strumOf(value: unknown): StrumPattern {
  if (!isObject(value)) return refuse('a strum pattern is damaged')
  const { division, triplets } = value
  if (!isOneOf(division, DIVISIONS)) {
    return refuse('a strum pattern’s steps have no length')
  }
  const tempo = optional(value.tempo, tempoOf)
  const strokes = listOf(value.strokes, MOST.steps, 'strokes', strokeOf)
  if (strokes.length === 0) return refuse('a strum pattern is empty')
  return {
    part: nameOf(value.part, LONGEST.name, 'the part of a strum pattern'),
    ...(tempo !== undefined && { tempo }),
    division,
    ...(triplets === true && { triplets }),
    strokes,
  }
}

function tempoOf(value: unknown): number {
  // A score's tempo may have a fraction, and so may one made of it.
  return typeof value === 'number' &&
    value >= LEAST.tempo &&
    value <= MOST.tempo
    ? value
    : refuse(`the tempo is not from ${LEAST.tempo} to ${MOST.tempo}`)
}

function shapeOf(value: unknown): ChordShape {
  if (!isObject(value)) return refuse('the shape of a chord is damaged')
  const { name } = value
  if (typeof name !== 'string' || !isChordName(name)) {
    return refuse('a chord’s shape has no chord’s name')
  }
  const frets = listOf(value.frets, MOST.strings, 'strings', (fret) =>
    fret === null ? null : whole(fret, 0, MOST.fret, 'a fret'),
  )
  return frets.length > 0
    ? { name, frets }
    : refuse('the shape of a chord is empty')
}

function keyOf(value: unknown): KeySignature {
  if (!isObject(value) || !isOneOf(value.mode, ['major', 'minor'])) {
    return refuse('its key is damaged')
  }
  return { fifths: whole(value.fifths, -7, 7, 'the key'), mode: value.mode }
}

function timeOf(value: unknown): TimeSignature {
  if (!isObject(value) || !isOneOf(value.beatType, [1, 2, 4, 8, 16, 32, 64])) {
    return refuse('its time signature is damaged')
  }
  const beats = whole(value.beats, 1, MOST.beats, 'the time signature')
  return { beats, beatType: value.beatType }
}

function unmovedOf(value: unknown): Unmoved {
  if (!isObject(value)) return refuse('what it was before it moved is damaged')
  return {
    key: keyOf(value.key),
    names: listOf(value.names, MOST.names, 'names from before', (name) =>
      typeof name === 'string' && (isChordName(name) || looksLikeChord(name))
        ? name
        : refuse('a name from before it moved is no chord’s'),
    ),
    keyUp: whole(value.keyUp, 0, 11, 'how far its key is moved'),
    namesUp: whole(value.namesUp, 0, 11, 'how far its chords are moved'),
  }
}

function shapesOf(value: unknown): ChordShape[] {
  const shapes = listOf(value, MOST.shapes, 'shapes of chords', shapeOf)
  const names = new Set(shapes.map(({ name }) => name))
  return names.size === shapes.length
    ? shapes
    : refuse('a chord has two shapes')
}

// Standard tuning goes without saying.
function tuningOf(value: unknown): number[] | undefined {
  const tuning = listOf(value, MOST.strings, 'strings', (string) =>
    whole(string, 0, MOST.midi, 'the note of a string'),
  )
  if (tuning.length === 0) return refuse('its tuning is empty')
  const isStandard = tuning.join() === STANDARD_GUITAR_TUNING.join()
  return isStandard ? undefined : tuning
}

// How much is drawn again where sections are only named, in characters of the
// file.
function drawnAgain(sections: Section[]): number {
  const sizes = new Map(
    sections.map((section) => [section, JSON.stringify(section).length]),
  )
  return sectionsPlayed({ sections }).reduce(
    (sum, played, index) =>
      played === sections[index] ? sum : sum + (sizes.get(played) ?? 0),
    0,
  )
}

// The song in some fields, or a `SongError` that says what no song has.
export function checkedSong(value: unknown, id: string): Song {
  if (!isObject(value)) return refuse('it is no song')
  const artist = optional(value.artist, (given) =>
    nameOf(given, LONGEST.title, 'the artist’s name'),
  )
  const key = optional(value.key, keyOf)
  const time = optional(value.time, timeOf)
  const tempo = optional(value.tempo, tempoOf)
  const duration = optional(value.duration, (given) =>
    whole(given, LEAST.duration, MOST.duration, 'how long it takes'),
  )
  const capo = optional(value.capo, (given) =>
    whole(given, 0, MOST.capo, 'the capo'),
  )
  const tuning = optional(value.tuning, tuningOf)
  const strums = optional(value.strums, (given) =>
    listOf(given, MOST.strums, 'strum patterns', strumOf),
  )
  const shapes = optional(value.shapes, shapesOf)
  const unmoved = optional(value.unmoved, unmovedOf)
  const sections = listOf(value.sections, MOST.sections, 'sections', sectionOf)
  const lines = sections.reduce((sum, section) => sum + section.lines.length, 0)
  if (lines > MOST.linesInSong) {
    return refuse(`it has over ${MOST.linesInSong} lines`)
  }
  if (drawnAgain(sections) > MOST.drawnAgain) {
    return refuse('its sections are named again too often')
  }
  return {
    id,
    schemaVersion: versionFor({ duration }),
    title: nameOf(value.title, LONGEST.title, 'the title'),
    ...(artist && { artist }),
    ...(key && { key }),
    ...(time && { time }),
    ...(tempo !== undefined && { tempo }),
    ...(duration !== undefined && { duration }),
    ...(capo && { capo }),
    ...(tuning && { tuning }),
    ...(strums?.length && { strums }),
    ...(shapes?.length && { shapes }),
    ...(unmoved && { unmoved }),
    sections,
  }
}
