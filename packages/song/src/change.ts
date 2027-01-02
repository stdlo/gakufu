// Changes to a song, each a new song.

import { movedChordName, type KeySignature } from '@gakufu/core/chordText'
import { isChordName } from './chordNames.ts'
import { inOctave, keyMoved, keyOf, semitonesAbove } from './key.ts'
import { chordsOf, lineWithNames, type NewNames } from './chords.ts'
import {
  SongError,
  type ChordPlace,
  type Line,
  type LinePlace,
  type Song,
  type Unmoved,
} from './song.ts'
import { createTeller, type Told } from './told.ts'

// The highest fret a capo goes to.
export const HIGHEST_CAPO = 12

type Changed = { song: Song; told: Told[] }

function withNames(song: Song, names: NewNames): Song {
  return {
    ...song,
    sections: song.sections.map((section) => ({
      ...section,
      lines: section.lines.map((line) => lineWithNames(line, names)),
    })),
  }
}

// One way to name every chord, and what only looks like one too.
function named(
  nameFor: (name: string) => string,
  left: NewNames['left'] = () => {},
): NewNames {
  return { chord: nameFor, odd: nameFor, left }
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
  withNames(
    song,
    named((name) => {
      names.push(name)
      return name
    }),
  )
  return names
}

// A name moved to another key. A root or a bass in a small letter stays in one,
// but for an A alone, since "a" would be taken for the word.
function movedName(name: string, semitones: number, key: KeySignature): string {
  const capital = name.replaceAll(/^[a-g]|(?<=\/)[a-g](?=[#b♯♭]?$)/g, (note) =>
    note.toUpperCase(),
  )
  const moved = movedChordName(capital, semitones, key)
  if (capital === name || moved === 'A') return moved
  const isSmall = (pattern: RegExp) => pattern.test(name)
  const withRoot = isSmall(/^[a-g]/)
    ? moved.slice(0, 1).toLowerCase() + moved.slice(1)
    : moved
  return isSmall(/\/[a-g][#b♯♭]?$/)
    ? withRoot.replace(/(?<=\/)[A-G](?=[#b]?$)/, (note) => note.toLowerCase())
    : withRoot
}

// Whether a name has another note in it than its root and its bass, as "G+F#"
// has, which is not moved with them.
function hasAnotherNote(name: string): boolean {
  return /[A-G]/.test(name.slice(1).replace(/\/[A-G](?:##|bb|[#b♯♭])?$/, ''))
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
    const now = namesUp === 0 ? name : movedName(name, namesUp, key)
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
): Changed {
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
  if (now.namesUp === first.namesUp) return { song: placed, told: [] }
  const { tell, told } = createTeller()
  const key = keyOfNames(placed)
  const beforeOf = namesBefore(song, first)
  const nameFor = (name: string) => {
    if (hasAnotherNote(name)) tell(`“${name}”, moved by its first note alone`)
    const before = beforeOf(name)
    if (before === undefined) return movedName(name, namesUp, key)
    return now.namesUp === 0 ? before : movedName(before, now.namesUp, key)
  }
  const left = (text: string) => tell(`“${text}”, which stays as it is`)
  const renamed = withNames(placed, named(nameFor, left))
  for (const { lines } of song.sections) {
    for (const { kind } of lines) {
      if (kind === 'riff') tell('Riffs of tab, whose frets stay as they are')
    }
  }
  return { song: renamed, told }
}

// The song so many semitones higher, or lower for a number below 0, with
// another chord held for each of its chords.
export function transposeSong(song: Song, semitones: number): Changed {
  return semitones === 0
    ? { song, told: [] }
    : moved(song, semitones, semitones)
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
    ? moved(song, higher, 0, capo)
    : moved(song, 0, -higher, capo)
}

// The name to show for a chord of a song: that of the shape that is held, as the
// song has it, or that of the chord which sounds.
export function shownName(
  song: Song,
  shown: 'shapes' | 'sounding',
): (name: string) => string {
  const above = semitonesAbove(song)
  if (shown === 'shapes' || above === 0) return (name) => name
  const key = keyOf(song)
  return (name) => movedName(name, above, key)
}

// The name to hold for a chord that is typed as it is shown: `shownName` the
// other way.
export function heldName(
  song: Song,
  shown: 'shapes' | 'sounding',
): (name: string) => string {
  const above = semitonesAbove(song)
  if (shown === 'shapes' || above === 0) return (name) => name
  const key = keyOfNames(song)
  return (name) => movedName(name, -above, key)
}

// The song as it is to be shown, with every name over its words and its riffs
// as `shownName` gives it. Its chords are at the same places as in the song.
export function shownSong(song: Song, shown: 'shapes' | 'sounding'): Song {
  return withNames(song, named(shownName(song, shown)))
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
  return withNames(
    song,
    named((name) => (name === from ? to : name)),
  )
}

// The chord at one place made another.
export function renameChordAt(song: Song, place: ChordPlace, to: string): Song {
  checkName(to)
  const line = song.sections[place.section]?.lines[place.line]
  if (!line || !chordsOf(line)[place.chord]) {
    throw new RangeError('No chord at this place of the song')
  }
  return withLine(song, place, lineWithNames(line, nameAt(place.chord, to)))
}

// Another name for one chord of a line, by its number among them.
function nameAt(chord: number, to: string): NewNames {
  return {
    chord: (name, index) => (index === chord ? to : name),
    odd: (name) => name,
    left: () => {},
  }
}

// The song with another line at a place, or with none there. A section that has
// no line left goes with it, since one that is only named is another played again.
function withLine(song: Song, place: LinePlace, line?: Line): Song {
  return {
    ...song,
    sections: song.sections.flatMap((section, index) => {
      if (index !== place.section) return [section]
      const lines = section.lines.toSpliced(
        place.line,
        1,
        ...(line ? [line] : []),
      )
      return lines.length > 0 ? [{ ...section, lines }] : []
    }),
  }
}

// The chord at one place so many semitones higher, or lower for a number below 0,
// spelled for the key the song is in.
export function moveChordAt(
  song: Song,
  place: ChordPlace,
  semitones: number,
): Song {
  const line = song.sections[place.section]?.lines[place.line]
  const chord = line && chordsOf(line)[place.chord]
  if (!chord) throw new RangeError('No chord at this place of the song')
  const to = movedName(chord.name, semitones, keyOfNames(song))
  return renameChordAt(song, place, to)
}

// The song without the chord at one place. Chords that stand alone have no line
// once the last of them is gone.
export function withoutChordAt(song: Song, place: ChordPlace): Song {
  const line = song.sections[place.section]?.lines[place.line]
  if (!line || !chordsOf(line)[place.chord]) {
    throw new RangeError('No chord at this place of the song')
  }
  if (line.kind !== 'words' && line.kind !== 'chords') {
    return withLine(song, place, lineWithNames(line, nameAt(place.chord, '')))
  }
  const chords = line.chords.toSpliced(place.chord, 1)
  const isNothing = line.kind === 'chords' && chords.length === 0
  // The spaces up to a chord that stood last are for it alone.
  const end = Math.max(chords.at(-1)?.at ?? 0, line.text.trimEnd().length)
  const text = line.text.slice(0, end)
  return withLine(
    song,
    place,
    isNothing ? undefined : { ...line, text, chords },
  )
}

export function withoutLine(song: Song, place: LinePlace): Song {
  return withLine(song, place)
}
