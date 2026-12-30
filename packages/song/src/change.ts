// Changes to a song, each a new song.

import { movedChordName, type KeySignature } from '@gakufu/core/chordText'
import { isChordName } from './chordNames.ts'
import { inOctave, keyMoved, keyOf, semitonesAbove } from './key.ts'
import {
  chordsOf,
  SongError,
  type ChordPlace,
  type Line,
  type PlacedChord,
  type Song,
  type Unmoved,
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

// The key the names of the chords are in, which are of the shapes held. That of
// a moved song is found from the key it had, so that it is the same whichever
// way the song came there.
function keyOfNames(song: Song): KeySignature {
  const { unmoved = { key: keyOf(song), keyUp: 0, namesUp: 0 } } = song
  const { key, keyUp, namesUp } = unmoved
  const aboveBefore = semitonesAbove(song) - keyUp + namesUp
  return keyMoved(keyMoved(key, -aboveBefore), namesUp)
}

function namesIn(song: Song): string[] {
  const names: string[] = []
  withNames(song, (name) => {
    names.push(name)
    return name
  })
  return names
}

// Gives each name of a moved song, from first to last, the one it had before.
// Names that were two may be one now, as A# and Bb both are B, and then each
// goes back to its own by the order they stand in. A name that is new since
// has none.
function namesBefore(
  song: Song,
  { names, namesUp }: Unmoved,
): (name: string) => string | undefined {
  const key = keyOfNames(song)
  const before = new Map<string, string[]>()
  for (const name of names.toReversed()) {
    const now = namesUp === 0 ? name : movedChordName(name, namesUp, key)
    const known = before.get(now)
    if (known) known.push(name)
    else before.set(now, [name])
  }
  return (name) => {
    const left = before.get(name) ?? []
    return left.length > 1 ? left.pop() : left[0]
  }
}

// The song with its key and its chord names so many semitones higher, over the
// capo it is then played with.
function moved(
  song: Song,
  keyUp: number,
  namesUp: number,
  capo = song.capo,
): Song {
  const { unmoved, capo: _, ...others } = song
  const first = unmoved ?? {
    key: keyOf(song),
    names: namesIn(song),
    keyUp: 0,
    namesUp: 0,
  }
  const now: Unmoved = {
    ...first,
    keyUp: inOctave(first.keyUp + keyUp),
    namesUp: inOctave(first.namesUp + namesUp),
  }
  const placed: Song = {
    ...others,
    key: keyMoved(first.key, now.keyUp),
    ...(capo && { capo }),
    ...((now.keyUp !== 0 || now.namesUp !== 0) && { unmoved: now }),
  }
  if (now.namesUp === first.namesUp) return placed
  const key = keyOfNames(placed)
  const beforeOf = namesBefore(song, first)
  return withNames(placed, (name) => {
    const before = beforeOf(name)
    if (before === undefined) return movedChordName(name, namesUp, key)
    return now.namesUp === 0 ? before : movedChordName(before, now.namesUp, key)
  })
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
  return {
    song: moved(song, semitones, semitones),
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
  const higher = capo - (song.capo ?? 0)
  if (higher === 0) return { song, told: [] }
  return keep === 'shapes'
    ? { song: moved(song, higher, 0, capo), told: [] }
    : { song: moved(song, 0, -higher, capo), told: tellOfRiffs(song) }
}

// The name to show for each chord of a song: that of the shape that is held, as
// the song has it, or that of the chord which sounds.
export function shownName(
  song: Song,
  shown: 'shapes' | 'sounding',
): (name: string) => string {
  const above = semitonesAbove(song)
  if (shown === 'shapes' || above === 0) return (name) => name
  const key = keyOf(song)
  return (name) => movedChordName(name, above, key)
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
