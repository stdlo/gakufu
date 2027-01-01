// What a text says of the whole song, and which of its lines say that and
// nothing else. Those are taken out, for the song says it now. Any other line
// about the song stays in it as a remark.

import {
  capoIn,
  directiveIn,
  keyIn,
  keyNamed,
  sectionOf,
  shapesIn,
  timeIn,
  titleIn,
  tuningGiven,
  withPlainSigns,
  type KeySignature,
} from '@gakufu/core/chordText'
import { quartersIn, type NoteValue } from '@gakufu/core'
import { MOST } from '../checked.ts'
import { isChordName, isKnownChord } from '../chordNames.ts'
import { durationTyped } from '../duration.ts'
import { isOfSheet } from '../remarks.ts'
import type { ChordShape, Song } from '../song.ts'
import { beatIn } from '../strum.ts'
import type { Teller } from '../told.ts'
import { hasWord, type TypedLine } from './line.ts'
import type { Piece } from './riffs.ts'

export type Facts = Partial<
  Pick<Song, 'title' | 'artist' | 'time' | 'duration' | 'capo' | 'tuning'>
> & {
  tempo?: { number: number; note?: NoteValue }
  // As the text gives it.
  key?: KeySignature
  // ChordPro counts its key from the shapes, whatever the capo.
  isKeyOfShapes?: boolean
  shapes: ChordShape[]
}

type Settled = Omit<Facts, 'shapes' | 'isKeyOfShapes'>

// Takes a value unless there is one already, and says whether the song now has
// this one.
function settle<Name extends keyof Settled>(
  facts: Settled,
  name: Name,
  value: Settled[Name],
): boolean {
  if (value === undefined) return false
  facts[name] ??= value
  return JSON.stringify(facts[name]) === JSON.stringify(value)
}

// A number, and the note it counts where that is drawn: "♩. = 60".
const NUMBER = String.raw`(?<number>\d{2,3}(?:\.\d+)?)(?![\d.])`
const NOTE = String.raw`(?<note>[♩♪] ?\.?)\s*=\s*`
const TEMPOS = [
  String.raw`\b(?:tempo|bpm)\b[^\w♩♪]{0,3}(?:${NOTE})?${NUMBER}`,
  String.raw`(?:${NOTE}|(?<![\d.]))${NUMBER} ?bpm\b`,
  NOTE + NUMBER,
].map((pattern) => new RegExp(pattern, 'i'))

type Tempo = NonNullable<Facts['tempo']>

function tempoIn(text: string): Tempo | undefined {
  const found = TEMPOS.map((pattern) => pattern.exec(text)?.groups).find(
    (groups) => groups !== undefined,
  )
  const number = Number(found?.number)
  if (!(number > 0)) return undefined
  const note = found?.note
  if (!note) return { number }
  const base = note.startsWith('♩') ? 'quarter' : 'eighth'
  return { number, note: { base, dots: note.endsWith('.') ? 1 : 0 } }
}

// The tempo of a song in beats of its time, which is what a number counts that
// has no note.
export function tempoOf(
  { tempo }: Facts,
  song: Pick<Song, 'time' | 'strums'>,
): number | undefined {
  if (!tempo) return undefined
  const { number, note } = tempo
  return note ? (number * quartersIn(note)) / quartersIn(beatIn(song)) : number
}

const STRING_NAMES = String.raw`(?:[A-Ga-g][#b]?[\s,-]*){4,8}`

// The lines that say one thing of the song and no more.
const WHOLE = {
  capo: /^\W*capo\W{0,3}(?:(?:on|at) )?(?:the )?\d{1,2}(?:st|nd|rd|th)?(?: fret)?\W*$|^\W*\d{1,2}(?:st|nd|rd|th) fret capo\W*$/i,
  time: /^\W*(?:time(?: signature)?)?\W*\d{1,2}\/\d{1,2}(?: time)?\W*$/i,
  key: /^\W*key\W*(?:of )?[A-G][#b]?\s*(?:m|maj|min|major|minor)?\W*$/i,
  tempo:
    /^\W*(?:tempo|bpm)\W*\d{2,3}(?:\.\d+)?(?: ?bpm)?\W*$|^\W*\d{2,3}(?:\.\d+)? ?bpm\W*$|^\W*[♩♪][ .]*=\s*\d{2,3}(?:\.\d+)?\W*$/i,
  tuning: new RegExp(
    String.raw`^\s*${STRING_NAMES}$|` +
      String.raw`^\W*(?:(?:standard|guitar) )?tun(?:e|ed|ing)(?: to)?\W*` +
      String.raw`(?:standard\W*)?(?:drop(?:ped)?[ -]?[cd]|open[ -]?[deg]|` +
      String.raw`double drop[ -]?d|dadgad|${STRING_NAMES})?` +
      String.raw`(?:\W*standard)?\W*$`,
    'i',
  ),
}

// Takes what a line says of the song, and says whether the song now has all of
// it.
function takeSaid(facts: Facts, text: string): boolean {
  const plain = withPlainSigns(text)
  const has = {
    capo: settle(facts, 'capo', capoIn(plain)),
    time: settle(facts, 'time', timeIn(plain)),
    key: settle(facts, 'key', keyIn(plain)),
    tempo: settle(facts, 'tempo', tempoIn(plain)),
    tuning: settle(facts, 'tuning', tuningGiven(plain)),
  }
  return (
    (has.capo && WHOLE.capo.test(plain)) ||
    (has.time && WHOLE.time.test(plain)) ||
    (has.key && WHOLE.key.test(plain)) ||
    (has.tempo && WHOLE.tempo.test(plain)) ||
    (has.tuning && WHOLE.tuning.test(plain))
  )
}

// Adds the shape of a chord that has none yet, and says whether the song now
// has this one.
export function addShape(shapes: ChordShape[], shape: ChordShape): boolean {
  const known = shapes.find(({ name }) => name === shape.name)
  if (known) return known.frets.join() === shape.frets.join()
  const isOnNeck = shape.frets.every((fret) => Number(fret) <= MOST.fret)
  if (!isChordName(shape.name) || !isOnNeck) return false
  shapes.push(shape)
  return true
}

function takeShapes(facts: Facts, text: string): boolean {
  let rest = withPlainSigns(text)
  const shapes = shapesIn(rest, isKnownChord)
  const areAll = shapes.map(({ name, written, frets }) => {
    rest = rest.replace(name, '').replace(written, '')
    const shape = { name, frets: frets.map((fret) => fret ?? null) }
    return addShape(facts.shapes, shape)
  })
  const isRest = hasWord(rest.replace(/^\W*chords?(?: used| shapes)?\W/i, ''))
  return shapes.length > 0 && areAll.every(Boolean) && !isRest
}

// "Artist: The Band", "by: The Band", or "Title: The Song".
function takeNamed(facts: Facts, text: string): boolean {
  const [, what = '', value = ''] =
    /^\s*(title|song|artist|by)\s*[:=]\s*(\S.*?)\s*$/i.exec(text) ?? []
  if (!value) return false
  return settle(
    facts,
    /^(?:title|song)$/i.test(what) ? 'title' : 'artist',
    value,
  )
}

const DIRECTIVES = new Map<string, (facts: Facts, value: string) => boolean>([
  ['title', (facts, value) => settle(facts, 'title', value)],
  ['t', (facts, value) => settle(facts, 'title', value)],
  ['artist', (facts, value) => settle(facts, 'artist', value)],
  ['subtitle', (facts, value) => settle(facts, 'artist', value)],
  ['st', (facts, value) => settle(facts, 'artist', value)],
  ['capo', (facts, value) => settle(facts, 'capo', capoIn(`capo ${value}`))],
  ['time', (facts, value) => settle(facts, 'time', timeIn(value))],
  [
    'tempo',
    (facts, value) => settle(facts, 'tempo', tempoIn(`tempo ${value}`)),
  ],
  [
    'duration',
    (facts, value) => settle(facts, 'duration', durationTyped(value)),
  ],
  [
    'key',
    (facts, value) => {
      facts.isKeyOfShapes ??= facts.key === undefined
      return settle(facts, 'key', keyNamed(withPlainSigns(value)))
    },
  ],
  [
    'tuning',
    (facts, value) =>
      settle(facts, 'tuning', tuningGiven(`Tuning: ${withPlainSigns(value)}`)),
  ],
])

const DEFINED =
  /^(\S+)\s+(?:base-fret\s+(\d{1,2})\s+)?frets\s+((?:(?:-1|\d{1,2}|[xn])(?:\s+|$)){1,12})(fingers(?:\s+[-\dtxn]+)*\s*)?$/i

// The shape a directive such as "{define: Am base-fret 1 frets x 0 2 2 1 0}"
// gives. Its frets are counted from the base fret, but for an open string.
function takeDefined(facts: Facts, value: string, { tell }: Teller): boolean {
  const [, name = '', base = '1', typed = '', fingers] =
    DEFINED.exec(withPlainSigns(value)) ?? []
  const frets = typed
    .trim()
    .split(/\s+/)
    .map((fret) => {
      const number = /^\d+$/.test(fret) ? Number(fret) : null
      return number ? number + Number(base) - 1 : number
    })
  const isTaken = addShape(facts.shapes, { name, frets })
  if (isTaken && fingers) tell('Finger numbers of chord shapes')
  return isTaken
}

// What ChordPro says of a song that this one has no field for is kept as it is.
const REMARKED =
  /^(?:sorttitle|composer|lyricist|arranger|copyright|album|year)$/

// A directive as nothing where the song has what it says, a remark where it
// says something else of the song, or itself.
function withoutDirective(
  facts: Facts,
  line: TypedLine,
  teller: Teller,
): Piece[] {
  let { name, value } = directiveIn(line.text)
  if (name === 'meta') {
    const [, item = '', said = ''] = /^(\S+)\s+(.*)$/.exec(value) ?? []
    name = item.toLowerCase()
    value = said
  }
  const take = DIRECTIVES.get(name)
  const isShape = name === 'define' || name === 'chord'
  if (!take && !isShape && !REMARKED.test(name)) return [{ kind: 'line', line }]
  if (!value || take?.(facts, value)) return []
  if (isShape && takeDefined(facts, value, teller)) return []
  const named = name.slice(0, 1).toUpperCase() + name.slice(1)
  return [{ kind: 'remark', number: line.number, text: `${named}: ${value}` }]
}

// Whether a piece is sung or played, or names a part of the song.
function isOfMusic(piece: Piece): boolean {
  if (piece.kind !== 'line') return piece.kind === 'riff'
  const { read, text } = piece.line
  return (
    read.kind === 'chords' ||
    read.kind === 'inline' ||
    sectionOf(read) !== undefined ||
    (read.kind === 'directive' &&
      /^(?:start_of_|section|words|chords)/.test(directiveIn(text).name))
  )
}

// Takes what a piece says of the song, and gives what is left of it. Words that
// say nothing are left as they are, for they may be sung.
function withoutFact(
  piece: Piece,
  isBeforeMusic: boolean,
  facts: Facts,
  teller: Teller,
): Piece[] {
  if (piece.kind !== 'line') return [piece]
  const { line } = piece
  const { read, text, number } = line
  if (read.kind === 'directive') return withoutDirective(facts, line, teller)
  if (read.kind === 'shape') return takeShapes(facts, text) ? [] : [piece]
  const isWords = read.kind === 'words' && isBeforeMusic
  if (read.kind !== 'fact' && !isWords) return [piece]
  const isTaken =
    takeSaid(facts, text) || takeShapes(facts, text) || takeNamed(facts, text)
  if (isTaken) return []
  return isWords && !isOfSheet(text)
    ? [piece]
    : [{ kind: 'remark', number, text: text.trim() }]
}

// "The Song Chords by The Band", as a page names it.
const PAGE_NAME =
  /^\s*(.+?)\s+(?:(?:ukulele )?chords|(?:guitar |bass )?tabs?)\s+by\s+(.+?)\s*$/i

// The title and the artist in the words a text starts with, and how many lines
// they are in. One line alone is a title. Two are a title and an artist where
// the second starts with "by" or is the artist the song has, or where what tells
// of the song or is played comes right after them. Any others are words.
function namesIn(
  [first = '', second = '', ...others]: string[],
  isMusicNext: boolean,
  knownArtist: string | undefined,
): { title: string; artist?: string; lines: number } | undefined {
  const [, named, player] = PAGE_NAME.exec(first) ?? []
  if (named !== undefined && player !== undefined) {
    return { title: named, artist: player, lines: 1 }
  }
  const title = titleIn(first)
  if (title === undefined || others.length > 0) return undefined
  if (!second) return { title, lines: 1 }
  const [, by] = /^\s*by\s+(\S.*?)\s*$/i.exec(second) ?? []
  const artist = by ?? second.trim()
  const areNames = by !== undefined || artist === knownArtist || isMusicNext
  return areNames ? { title, artist, lines: 2 } : undefined
}

// Takes the title and the artist from the words a text starts with, tells of
// each that was not known, and gives how many of the lines say no more than the
// song now does.
function takeNames(
  lines: TypedLine[],
  isMusicNext: boolean,
  facts: Facts,
  { tell }: Teller,
): number {
  const texts = lines.map(({ text }) => text)
  const { title: knownTitle, artist: knownArtist } = facts
  const names = namesIn(texts, isMusicNext, knownArtist)
  if (!names) return 0
  const { title, artist, lines: count } = names
  if (!settle(facts, 'title', title)) return 0
  if (!knownTitle) tell(`“${title}”, taken for the title`, lines[0]?.number)
  if (artist === undefined) return count
  if (!settle(facts, 'artist', artist)) return count - 1
  if (!knownArtist) {
    tell(`“${artist}”, taken for the artist`, lines[count - 1]?.number)
  }
  return count
}

// Takes what the lines of a text say of the song, and gives the pieces that
// are left. The first to say a thing is taken.
export function withoutFacts(
  pieces: Piece[],
  facts: Facts,
  teller: Teller,
): Piece[] {
  const start = pieces.findIndex(isOfMusic)
  const left = pieces.map((piece, index) =>
    withoutFact(piece, index < start, facts, teller),
  )
  // The words a text starts with, up to the first line of anything else.
  const isWords = (piece: Piece | undefined, index: number) =>
    index < start &&
    piece?.kind === 'line' &&
    piece.line.read.kind === 'words' &&
    left[index]?.[0] === piece
  const from = pieces.findIndex(isWords)
  if (from === -1) return left.flat()
  const length = pieces
    .slice(from)
    .findIndex((piece, index) => !isWords(piece, from + index))
  const lines = pieces
    .slice(from, from + length)
    .flatMap((piece) => (piece.kind === 'line' ? [piece.line] : []))
  const next = pieces[from + length]
  const isMusicNext =
    next?.kind === 'riff' ||
    (next?.kind === 'line' &&
      (next.line.read.section !== undefined ||
        !['blank', 'remark'].includes(next.line.read.kind)))
  const taken = takeNames(lines, isMusicNext, facts, teller)
  return left.toSpliced(from, taken).flat()
}
