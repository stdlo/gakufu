// A text into a song: one copied from a page, typed by hand, or in ChordPro.

import {
  isDoubleSpaced,
  isKeyOfNames,
  keyNamed,
  setAside,
  type KeySignature,
  type SentSheet,
  type SheetLine,
} from '@gakufu/core/chordText'
import { chordTones } from '@gakufu/theory'
import { checkedSong } from '../checked.ts'
import { chordNames } from '../chords.ts'
import { keyMoved, semitonesAbove } from '../key.ts'
import { orSongError } from '../refusals.ts'
import { SongError, type Song } from '../song.ts'
import { patternOnPage } from '../strum.ts'
import { createTeller, type Teller, type Told } from '../told.ts'
import { sectionsOf } from './body.ts'
import { addShape, tuningGiven, withoutFacts, type Facts } from './facts.ts'
import { linesOfText } from './line.ts'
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
  const typed = linesOfText(text)
  const isSpaced = isDoubleSpaced(typed.map((line) => line.text))
  const lines = isSpaced ? typed.filter((line) => line.text) : typed
  const teller = createTeller()
  const pieces = withoutFacts(withListsAside(withRiffs(lines)), facts, teller)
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

// The song in a sheet that a tab's page sent. What the page says of it comes
// before what its text says, which stays as a remark where it is another thing.
export function readSentSheet(
  sheet: SentSheet,
  id: string,
): { song: Song; told: Told[] } {
  const { text, title, artist, capo, tuning, key, shapes, strums } = sheet
  const facts: Facts = {
    ...(title && { title }),
    ...(artist && { artist }),
    ...(capo > 0 && { capo }),
    shapes: [],
  }
  const { tell, told } = createTeller()
  if (tuning) {
    const strings = tuningGiven(`Tuning: ${tuning}`)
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
