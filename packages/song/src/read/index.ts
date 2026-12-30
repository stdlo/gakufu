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
import { SongError, type Song } from '../song.ts'
import { patternOnPage } from '../strum.ts'
import { createTeller, type Teller, type Told } from '../told.ts'
import { sectionsOf } from './body.ts'
import { addShape, withoutFacts, type Facts } from './facts.ts'
import { linesCut, linesOfText, type TypedLine } from './line.ts'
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

// The lines of a sheet as pieces, without the blank ones where there is one
// after every line.
function piecesOf(typed: TypedLine[]): Piece[] {
  const isSpaced = isDoubleSpaced(typed.map(({ text }) => text))
  const lines = isSpaced ? typed.filter(({ text }) => text) : typed
  return withListsAside(withRiffs(lines))
}

// Whether a text is a tab: it has strings, and no chord but over them, so that
// its words, if any, say nothing of how to play. A tab may be longer than any
// song, so it is told before the text is held to what a song may be.
export function isTabAlone(text: string): boolean {
  const lines = sectionsOf(piecesOf(linesCut(text)), createTeller()).flatMap(
    (section) => section.lines,
  )
  const [riffs, others] = [
    lines.filter(({ kind }) => kind === 'riff'),
    lines.filter(({ kind }) => kind !== 'riff'),
  ]
  return riffs.length > 0 && !others.some((line) => chordsOf(line).length > 0)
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

// Reads what a text says beyond what is already known of its song. The shapes
// it gives come before those of its page.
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
  const pieces = withoutFacts(piecesOf(linesOfText(text)), facts, teller)
  const sections = sectionsOf(pieces, teller)
  for (const shape of page.shapes ?? []) addShape(facts.shapes, shape)
  const { strums } = page
  const song = checkedSong(
    { title: '', ...facts, strums, key: undefined, sections },
    id,
  )
  const isPlayed =
    chordNames(song).length > 0 ||
    sections.some(({ lines: those }) =>
      those.some(({ kind }) => kind === 'riff'),
    )
  if (!isPlayed) {
    throw new SongError(
      'No chord names and no tab lines, so this is no song sheet.',
    )
  }
  const key = soundingKeyOf(facts, song, teller)
  return { song: { ...song, ...(key && { key }) }, told: teller.told }
}

// The song in a text, and what of the text it has in another way or not at
// all. A text that is no song is refused with a `SongError`.
export function readSong(
  text: string,
  id: string,
): { song: Song; told: Told[] } {
  return orSongError(() => songIn(text, id, { shapes: [] }))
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
