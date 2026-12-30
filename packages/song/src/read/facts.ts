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
  tuningIn,
  withPlainSigns,
  type KeySignature,
} from '@gakufu/core/chordText'
import { MOST } from '../checked.ts'
import { isChordName, isKnownChord } from '../chordNames.ts'
import type { ChordShape, Song } from '../song.ts'
import { hasWord, type TypedLine } from './line.ts'
import type { Piece } from './riffs.ts'

export type Facts = Partial<
  Pick<Song, 'title' | 'artist' | 'time' | 'tempo' | 'capo' | 'tuning'>
> & {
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

const TEMPOS = [
  /\b(?:tempo|bpm)\b\W{0,3}(\d{2,3})(?![\d.])/i,
  /(?<![\d.])(\d{2,3}) ?bpm\b/i,
]

function tempoIn(text: string): number | undefined {
  const [found] = TEMPOS.flatMap((pattern) => pattern.exec(text)?.[1] ?? [])
  return Number(found) > 0 ? Number(found) : undefined
}

const STRING_NAMES = String.raw`(?:[A-Ga-g][#b]?[\s,-]*){4,8}`

// How many strings a line names, or six where it names none.
function stringsNamed(text: string): number {
  const [names = ''] =
    new RegExp(`(?<![A-Za-z])${STRING_NAMES}(?![A-Za-z])`).exec(text) ?? []
  return names.match(/[A-Ga-g][#b]?/g)?.length ?? 6
}

export function tuningGiven(text: string): number[] | undefined {
  const plain = withPlainSigns(text)
  return tuningIn(plain, stringsNamed(plain))
}

// The lines that say one thing of the song and no more.
const WHOLE = {
  capo: /^\W*capo\W{0,3}(?:(?:on|at) )?(?:the )?\d{1,2}(?:st|nd|rd|th)?(?: fret)?\W*$|^\W*\d{1,2}(?:st|nd|rd|th) fret capo\W*$/i,
  time: /^\W*(?:time(?: signature)?)?\W*\d{1,2}\/\d{1,2}(?: time)?\W*$/i,
  key: /^\W*key\W*(?:of )?[A-G][#b]?\s*(?:m|maj|min|major|minor)?\W*$/i,
  tempo: /^\W*(?:tempo|bpm)\W*\d{2,3}(?: ?bpm)?\W*$|^\W*\d{2,3} ?bpm\W*$/i,
  tuning: new RegExp(
    String.raw`^\W*(?:(?:standard|guitar) )?tun(?:ing|ed)(?: to)?\W*` +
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

// "The Song Chords by The Band", as a page names it, or a title alone.
function takeTitle(facts: Facts, text: string): boolean {
  const [, title, artist] =
    /^\s*(.+?)\s+(?:(?:ukulele )?chords|(?:guitar |bass )?tabs?)\s+by\s+(.+?)\s*$/i.exec(
      text,
    ) ?? []
  if (title === undefined) return settle(facts, 'title', titleIn(text))
  const isTitle = settle(facts, 'title', title)
  return settle(facts, 'artist', artist) && isTitle
}

// "Artist: The Band", "by The Band", or "Title: The Song".
function takeNamed(facts: Facts, text: string): boolean {
  const [, what = '', value = ''] =
    /^\s*(title|song|artist|by)\s*[:=]\s*(\S.*?)\s*$/i.exec(text) ??
    /^\s*(by)\s+(\S.*?)\s*$/i.exec(text) ??
    []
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
    'key',
    (facts, value) => {
      facts.isKeyOfShapes ??= facts.key === undefined
      return settle(facts, 'key', keyNamed(withPlainSigns(value)))
    },
  ],
  [
    'tuning',
    (facts, value) => settle(facts, 'tuning', tuningGiven(`Tuning: ${value}`)),
  ],
])

const DEFINED =
  /^(\S+)\s+(?:base-fret\s+(\d{1,2})\s+)?frets\s+((?:(?:-1|\d{1,2}|[xn])(?:\s+|$)){1,12})(.*)$/i

// The shape a directive such as "{define: Am base-fret 1 frets x 0 2 2 1 0}"
// gives. Its frets are counted from the base fret, but for an open string.
function takeDefined(facts: Facts, value: string): boolean {
  const [, name = '', base = '1', typed = '', rest] =
    DEFINED.exec(withPlainSigns(value)) ?? []
  const frets = typed
    .trim()
    .split(/\s+/)
    .map((fret) => {
      const number = /^\d+$/.test(fret) ? Number(fret) : null
      return number ? number + Number(base) - 1 : number
    })
  return rest === '' && addShape(facts.shapes, { name, frets })
}

// What ChordPro says of a song that this one has no field for is kept as it is.
const REMARKED =
  /^(?:sorttitle|composer|lyricist|arranger|copyright|album|year|duration)$/

// A directive as nothing where the song has what it says, a remark where it
// says something else of the song, or itself.
function withoutDirective(facts: Facts, line: TypedLine): Piece[] {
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
  if (isShape && takeDefined(facts, value)) return []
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

// Where the music starts: at the first line of it, or at the words right over
// that where there are two or more, which are sung. One alone is a title, unless
// the song has one.
function startOfMusic(pieces: Piece[], hasTitle: boolean): number {
  const first = pieces.findIndex(isOfMusic)
  const piece = pieces[first]
  if (piece?.kind !== 'line' || piece.line.read.section !== undefined) {
    return first
  }
  const isWords = (other: Piece | undefined) =>
    other?.kind === 'line' && other.line.read.kind === 'words'
  let start = first
  while (isWords(pieces[start - 1])) start -= 1
  return hasTitle || first - start > 1 ? start : first
}

// Takes what the lines of a text say of the song, and gives the pieces that
// are left. The first to say a thing is taken.
export function withoutFacts(pieces: Piece[], facts: Facts): Piece[] {
  const start = startOfMusic(pieces, Boolean(facts.title))
  let isTitleNext = true
  return pieces.flatMap((piece, index): Piece[] => {
    if (piece.kind !== 'line') return [piece]
    const { line } = piece
    const { read, text, number } = line
    if (read.kind === 'directive') return withoutDirective(facts, line)
    if (read.kind === 'shape') {
      return takeShapes(facts, text) ? [] : [piece]
    }
    const isHeading = index < start && read.kind === 'words'
    if (read.kind !== 'fact' && !isHeading) return [piece]
    if (takeSaid(facts, text) || takeShapes(facts, text)) return []
    if (takeNamed(facts, text)) return []
    if (isHeading && isTitleNext) {
      isTitleNext = false
      if (takeTitle(facts, text)) return []
    }
    return [{ kind: 'remark', number, text: text.trim() }]
  })
}
