// Changes to a song, each a new song.

import {
  intervalForSemitones,
  transposeChordSymbol,
  type KeySignature,
} from '@gakufu/core/chordText'
import { isChordName } from './chordNames.ts'
import { keyMoved, keyOf, semitonesAbove } from './key.ts'
import {
  chordsOf,
  SongError,
  type ChordPlace,
  type Line,
  type PlacedChord,
  type Song,
} from './song.ts'
import { createTeller, type Told } from './told.ts'

// The highest fret a capo goes to.
export const HIGHEST_CAPO = 12

type Changed = { song: Song; told: Told[] }

function withChords(
  line: Line,
  change: (chord: PlacedChord, index: number) => PlacedChord,
): Line {
  return line.kind === 'words' || line.kind === 'chords'
    ? { ...line, chords: line.chords.map(change) }
    : line
}

function withNames(song: Song, nameFor: (name: string) => string): Song {
  return {
    ...song,
    sections: song.sections.map((section) => ({
      ...section,
      lines: section.lines.map((line) =>
        withChords(line, (chord) => ({ ...chord, name: nameFor(chord.name) })),
      ),
    })),
  }
}

// Another name for each chord so many semitones higher, spelled for the key
// they then are in.
function namesMoved(
  key: KeySignature,
  semitones: number,
): (name: string) => string {
  if (semitones === 0) return (name) => name
  const interval = intervalForSemitones(semitones, key)
  const moved = keyMoved(key, semitones)
  return (name) => transposeChordSymbol(name, interval, moved)
}

// The key the names of the chords are in, which are of the shapes held.
function keyOfNames(song: Song): KeySignature {
  return keyMoved(keyOf(song), -semitonesAbove(song))
}

function countRiffs({ sections }: Song): number {
  return sections
    .flatMap(({ lines }) => lines)
    .filter(({ kind }) => kind === 'riff').length
}

function tellOfRiffs(song: Song): Told[] {
  const { tell, told } = createTeller()
  for (let riff = 0; riff < countRiffs(song); riff += 1) {
    tell('Riffs of tab, whose frets stay as they are')
  }
  return told
}

// The song so many semitones higher, or lower for a number below 0, with
// another chord held for each of its chords.
export function transposeSong(song: Song, semitones: number): Changed {
  if (semitones === 0) return { song, told: [] }
  const moved = withNames(song, namesMoved(keyOfNames(song), semitones))
  return {
    song: { ...moved, key: keyMoved(keyOf(song), semitones) },
    told: tellOfRiffs(song),
  }
}

// The song with its capo at another fret, or at 0 for none. It keeps either its
// sound, with other shapes held for it, or its shapes, which then sound higher
// or lower.
export function withCapo(
  song: Song,
  capo: number,
  keep: 'sound' | 'shapes',
): Changed {
  if (!Number.isInteger(capo) || capo < 0 || capo > HIGHEST_CAPO) {
    throw new SongError(`A capo goes from fret 1 to ${HIGHEST_CAPO}.`)
  }
  const { capo: before = 0, ...others } = song
  const placed: Song = { ...others, ...(capo > 0 && { capo }) }
  const higher = capo - before
  if (higher === 0) return { song, told: [] }
  if (keep === 'shapes') {
    return {
      song: { ...placed, key: keyMoved(keyOf(song), higher) },
      told: [],
    }
  }
  return {
    song: withNames(
      { ...placed, key: keyOf(song) },
      namesMoved(keyOfNames(song), -higher),
    ),
    told: tellOfRiffs(song),
  }
}

// The name to show for each chord of a song: that of the shape that is held, as
// the song has it, or that of the chord which sounds.
export function shownName(
  song: Song,
  shown: 'shapes' | 'sounding',
): (name: string) => string {
  return shown === 'shapes'
    ? (name) => name
    : namesMoved(keyOfNames(song), semitonesAbove(song))
}

function checkName(name: string): void {
  if (!isChordName(name)) {
    throw new SongError(`“${name}” is no chord’s name. Write it as “Fmaj7”.`)
  }
}

// One chord made another at every place it stands. A chord with more to its
// name, as F/A has to F, is another chord and stays.
export function renameChord(song: Song, from: string, to: string): Song {
  checkName(to)
  return withNames(song, (name) => (name === from ? to : name))
}

// The chord at one place made another.
export function renameChordAt(song: Song, place: ChordPlace, to: string): Song {
  checkName(to)
  const line = song.sections[place.section]?.lines[place.line]
  if (!line || !chordsOf(line)[place.chord]) {
    throw new RangeError('No chord at this place of the song')
  }
  return {
    ...song,
    sections: song.sections.map((section, sectionIndex) =>
      sectionIndex === place.section
        ? {
            ...section,
            lines: section.lines.map((other, lineIndex) =>
              lineIndex === place.line
                ? withChords(other, (chord, index) =>
                    index === place.chord ? { ...chord, name: to } : chord,
                  )
                : other,
            ),
          }
        : section,
    ),
  }
}
