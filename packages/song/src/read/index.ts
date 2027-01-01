// A text into a song: one copied from a page, typed by hand, or in ChordPro.

import {
  isDoubleSpaced,
  isKeyOfNames,
  keyNamed,
  setAside,
  tuningGiven,
  withPlainSigns,
  type KeySignature,
  type SentSheet,
  type SheetLine,
} from '@gakufu/core/chordText'
import { chordTones } from '@gakufu/theory'
import { checkedSong } from '../checked.ts'
import { chordNames, chordsOf } from '../chords.ts'
import { keyMoved, semitonesAbove } from '../key.ts'
import { orSongError } from '../refusals.ts'
import { SongError, type Line, type Song } from '../song.ts'
import { patternOnPage } from '../strum.ts'
import { createTeller, type Teller, type Told } from '../told.ts'
import { sectionsOf } from './body.ts'
import { readWritten } from './explicit.ts'
import { addShape, tempoOf, withoutFacts, type Facts } from './facts.ts'
import {
  chordsAmongWords,
  hasWord,
  linesCut,
  linesOfText,
  type TypedLine,
} from './line.ts'
import { withRiffs, type Piece } from './riffs.ts'

// The lines around the riffs with those that only look like music marked as
// what they are, which only the lines beside them tell: a list of the chords
// that are used.
function withListsAside(pieces: Piece[]): Piece[] {
  const groups: SheetLine[][] = [[]]
  for (const piece of pieces) {
    if (piece.kind === 'line') groups.at(-1)?.push(piece.line.read)
    else groups.push([])
  }
  const read = setAside(groups).flat()
  let next = 0
  return pieces.map((piece) => {
    if (piece.kind !== 'line') return piece
    const { line } = piece
    const found = read[next] ?? line.read
    next += 1
    return { kind: 'line', line: { ...line, read: found } }
  })
}

// Whether a text is in ChordPro: it has a directive, and not only those that a
// song's own text is written with.
function isChordPro(pieces: Piece[]): boolean {
  return pieces.some(
    (piece) =>
      piece.kind === 'line' &&
      piece.line.read.kind === 'directive' &&
      readWritten(piece.line.text) === undefined,
  )
}

// The lines of a text with those of ChordPro that have words in parentheses
// apart from their chords, "(oh)   [G]", marked as sung. Elsewhere such words
// are a remark beside chords that are typed over the next line.
function withWordsSung(pieces: Piece[]): Piece[] {
  if (!isChordPro(pieces)) return pieces
  return pieces.map((piece) => {
    if (piece.kind !== 'line' || piece.line.read.kind !== 'chords') return piece
    const { line } = piece
    const { text, chords } = chordsAmongWords(line.read.text, false)
    if (chords.length === 0 || !hasWord(text)) return piece
    const read: SheetLine = { ...line.read, kind: 'inline', chords: undefined }
    return { kind: 'line', line: { ...line, read } }
  })
}

// What the lines of a sheet are, told by what is beside them.
function linesTold(typed: TypedLine[]): Piece[] {
  return withWordsSung(withListsAside(withRiffs(typed)))
}

// The lines of a sheet as pieces, without the blank ones where there is one
// after every line.
function piecesOf(typed: TypedLine[]): Piece[] {
  const isSpaced = isDoubleSpaced(typed.map(({ text }) => text))
  const lines = isSpaced ? typed.filter(({ text }) => text) : typed
  return linesTold(lines)
}

// The lines beside the strings of a text, but for those that tell of the whole
// song, or nothing for a text with no strings.
function linesBesideTab(pieces: Piece[]): Line[] | undefined {
  const teller = createTeller()
  const lines = sectionsOf(
    withoutFacts(pieces, { shapes: [] }, teller),
    teller,
  ).flatMap((section) => section.lines)
  const beside = lines.filter(({ kind }) => kind !== 'riff')
  return beside.length < lines.length ? beside : undefined
}

// Whether a text is a tab: it has strings, and no chord but over them, so that
// its words, if any, say nothing of how to play. A tab may be longer than any
// song, so it is told before the text is held to what a song may be.
export function isTab(text: string): boolean {
  const beside = linesBesideTab(piecesOf(linesCut(text)))
  return beside?.every((line) => chordsOf(line).length === 0) === true
}

// Whether a text is a tab with no words either. One in ChordPro is a song's all
// the same.
export function isTabAlone(text: string): boolean {
  const pieces = piecesOf(linesCut(text))
  if (isChordPro(pieces)) return false
  const beside = linesBesideTab(pieces)
  return (
    beside?.every(
      (line) => line.kind !== 'words' && chordsOf(line).length === 0,
    ) === true
  )
}

// The key of a song as it sounds. Over a capo a text may give either that or
// the key of the shapes, and the chords tell which.
function soundingKeyOf(
  { key, isKeyOfShapes = false }: Facts,
  song: Song,
  { tell }: Teller,
): KeySignature | undefined {
  const above = semitonesAbove(song)
  if (!key || above === 0) return key
  const named = chordNames(song).flatMap((name) => chordTones(name) ?? [])
  if (!isKeyOfShapes && !isKeyOfNames(key, named, above)) return key
  tell('The key, given for the shapes over the capo: it is kept as it sounds')
  return keyMoved(key, above)
}

// The song in some pieces of a text, beyond what is already known of it. The
// shapes they give come before those of its page.
function songOf(
  pieces: Piece[],
  id: string,
  facts: Facts,
  page: Pick<Song, 'strums' | 'shapes'>,
  teller: Teller,
): Song {
  const sections = sectionsOf(withoutFacts(pieces, facts, teller), teller)
  for (const shape of page.shapes ?? []) addShape(facts.shapes, shape)
  const { strums } = page
  const { time } = facts
  const tempo = tempoOf(facts, {
    ...(time && { time }),
    ...(strums && { strums }),
  })
  const song = checkedSong(
    { title: '', ...facts, strums, tempo, key: undefined, sections },
    id,
  )
  const key = soundingKeyOf(facts, song, teller)
  return { ...song, ...(key && { key }) }
}

function songIn(
  text: string,
  id: string,
  facts: Facts,
  page: Pick<Song, 'strums' | 'shapes'> = {},
): { song: Song; told: Told[] } {
  if (!text.trim()) {
    throw new SongError('No text here. Paste words with chords over them.')
  }
  const teller = createTeller()
  const pieces = piecesOf(linesOfText(text))
  const song = songOf(pieces, id, facts, page, teller)
  const lines = song.sections.flatMap((section) => section.lines)
  // Words alone may be any text, unless they are written as a song's.
  const isSong =
    chordNames(song).length > 0 ||
    lines.some(({ kind }) => kind === 'riff') ||
    (isChordPro(pieces) && lines.some(({ kind }) => kind === 'words'))
  if (!isSong) {
    throw new SongError(
      'No chord names and no tab lines, so this is no song sheet.',
    )
  }
  return { song, told: teller.told }
}

// The song in a text, and what of the text it has in another way or not at
// all. A text that is no song is refused with a `SongError`.
export function readSong(
  text: string,
  id: string,
): { song: Song; told: Told[] } {
  return orSongError(() => songIn(text, id, { shapes: [] }))
}

// A song that has no lines yet with those of its first text, and with what that
// says of the whole song where the song does not say it, as a sheet's text does.
export function songBegun(
  song: Song,
  text: string,
): { song: Song; told: Told[] } {
  const { shapes = [], strums, key, tempo, ...rest } = song
  const teller = createTeller()
  const pieces = linesTold(linesOfText(text))
  const facts = {
    ...rest,
    ...(key && { key }),
    ...(tempo && { tempo: { number: tempo } }),
    shapes: [...shapes],
  }
  const begun = songOf(pieces, song.id, facts, { strums }, teller)
  return { song: { ...begun, ...(key && { key }) }, told: teller.told }
}

// A sheet to make a song of, and what is known of it besides its text. A capo of
// 0 is none, whatever the text says.
export type SheetToRead = Omit<SentSheet, 'capo'> & { capo: number | undefined }

// The song in a sheet. What is known of it comes before what its text says,
// which stays as a remark where it is another thing.
export function readSentSheet(
  sheet: SheetToRead,
  id: string,
): { song: Song; told: Told[] } {
  const { text, title, artist, capo, tuning, key, shapes, strums } = sheet
  const facts: Facts = {
    ...(title && { title }),
    ...(artist && { artist }),
    ...(capo !== undefined && { capo }),
    shapes: [],
  }
  const { tell, told } = createTeller()
  if (tuning) {
    const strings = tuningGiven(`Tuning: ${withPlainSigns(tuning)}`)
    if (strings) facts.tuning = strings
    else tell(`The tuning “${tuning}”, which can’t be read`)
  }
  if (key) {
    const named = keyNamed(key)
    if (named) facts.key = named
    else tell(`The key “${key}”, which can’t be read`)
  }
  const patterns = strums.flatMap((strum) => {
    const pattern = patternOnPage(strum)
    if (!pattern) tell('Strum patterns that can’t be read')
    return pattern ?? []
  })
  const read = orSongError(() =>
    songIn(text, id, facts, {
      strums: patterns,
      shapes: shapes.map(({ name, frets }) => ({
        name,
        frets: frets.map((fret) => fret ?? null),
      })),
    }),
  )
  return { song: read.song, told: [...told, ...read.told] }
}
