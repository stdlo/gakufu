// The words of a voice's verses as plain text, and that text laid back onto
// the notes. A verse is a run of words: a space ends a word, a hyphen inside
// a word ends a syllable, `_` holds the syllable before for one more note,
// and `*` passes a note with nothing sung. `~` is a space between words under
// one note, and a backslash before a mark makes it a letter. A blank line
// ends a verse; a line break alone is a space.

import { produce } from 'immer'
import { LONGEST_TEXT, MOST_VERSES } from './file.ts'
import {
  eventAt,
  type Event,
  type EventRef,
  type Lyric,
  type Score,
  type VoiceRef,
} from './model.ts'
import { nextEvent } from './navigate.ts'
import { midiNumber } from './pitch.ts'

// What one note takes from a verse's text. `at` is where it is written in
// the text.
export type VerseToken =
  | { kind: 'syllable'; text: string; hyphenAfter: boolean; at: number }
  | { kind: 'held' | 'passed'; at: number }

// The marks, each with the letter it stands for after a backslash.
const MARKS = ['\\', '-', '_', '*', '~']

function isSpace(character: string | undefined): boolean {
  return character !== undefined && /\s/.test(character)
}

// Reads the tokens of one verse from `from` to `to` in a text.
function readVerse(text: string, from: number, to: number): VerseToken[] {
  const tokens: VerseToken[] = []
  let word = ''
  let wordAt = from
  const endSyllable = (hyphenAfter: boolean) => {
    if (word === '') return false
    tokens.push({ kind: 'syllable', text: word, hyphenAfter, at: wordAt })
    word = ''
    return true
  }
  // Has the word go on after the syllable being sung, which may be held for
  // some notes already. False when nothing is sung or it goes on already.
  const carryOn = () => {
    const sung = tokens.findLast(({ kind }) => kind !== 'held')
    if (sung?.kind !== 'syllable' || sung.hyphenAfter) return false
    sung.hyphenAfter = true
    return true
  }
  // A hyphen with no letters before it carries on the syllable before, or,
  // where that one is carried on already, holds it for one more note.
  const hyphenAlone = (at: number) => {
    if (!carryOn() && tokens.length > 0) tokens.push({ kind: 'held', at })
  }
  let index = from
  while (index < to) {
    const character = text[index] ?? ''
    const isWordStart =
      word === '' && (index === from || isSpace(text[index - 1]))
    // Hyphens that stand alone between two syllables, as `Ky -- ri`, are one
    // hyphen.
    const alone = isWordStart ? /^-+(?=\s|$)/.exec(text.slice(index, to)) : null
    if (alone) {
      carryOn()
      index += alone[0].length
      continue
    }
    if (word === '') wordAt = index
    if (character === '\\' && index + 1 < to) {
      word += text[index + 1]
      index += 2
      continue
    }
    if (isSpace(character)) endSyllable(false)
    else if (character === '-') {
      if (!endSyllable(true)) hyphenAlone(index)
    } else if (character === '_') {
      endSyllable(false)
      tokens.push({ kind: 'held', at: index })
    } else if (character === '*') {
      endSyllable(false)
      tokens.push({ kind: 'passed', at: index })
    } else word += character === '~' ? ' ' : character
    index += 1
  }
  endSyllable(false)
  return tokens
}

// The tokens of each verse of a text, the first verse first.
export function readVerses(text: string): VerseToken[][] {
  const verses: VerseToken[][] = []
  let from = 0
  for (const gap of [...text.matchAll(/\n[ \t]*(?:\n[ \t]*)+/g), undefined]) {
    const to = gap?.index ?? text.length
    const tokens = readVerse(text, from, to)
    if (tokens.length > 0) verses.push(tokens)
    from = to + (gap?.[0].length ?? 0)
  }
  return verses
}

// A syllable as it is written in a verse's text. Whatever space an import
// left inside it is a `~`, since any other would end the syllable.
function written(text: string): string {
  return Array.from(text, (character) => {
    if (isSpace(character)) return '~'
    return MARKS.includes(character) ? `\\${character}` : character
  }).join('')
}

function isTiedOn(event: Event): boolean {
  return event.notes.some(({ tieToNext }) => tieToNext)
}

// Whether every note of an event only goes on sounding from the event
// before, so that nothing new is sung at it.
function isTiedFrom(before: Event | undefined, event: Event): boolean {
  if (!before || event.notes.length === 0) return false
  const tied = before.notes.filter(({ tieToNext }) => tieToNext).map(midiNumber)
  return event.notes.every((note) => tied.includes(midiNumber(note)))
}

// A place of a voice where a syllable can be sung, and whether a slur or
// tie joins it to the note before, so that a syllable held there has its
// line or its hyphen drawn through it.
type Place = { ref: EventRef; isJoined: boolean }

// Where the words of a voice go, in order: every note that starts a sound,
// and whatever has words already, as the rests of a lead sheet without its
// melody have. A note tied from the one before takes none.
function placesIn(score: Score, voice: VoiceRef): Place[] {
  const places: Place[] = []
  const first = { ...voice, measure: 0, event: -1 }
  let before: Event | undefined
  let isInSlur = false
  let carries = false
  for (let ref = nextEvent(score, first); ref; ref = nextEvent(score, ref)) {
    const event = eventAt(score, ref)
    const hasNotes = event.notes.length > 0
    const isPlace =
      event.lyrics !== undefined || (hasNotes && !isTiedFrom(before, event))
    if (isPlace) places.push({ ref, isJoined: carries })
    if (event.slurEnd) isInSlur = false
    if (event.slurStart) isInSlur = true
    carries = hasNotes && (isInSlur || isTiedOn(event))
    before = event
  }
  return places
}

function isBefore(a: EventRef, b: EventRef): boolean {
  return a.measure < b.measure || (a.measure === b.measure && a.event < b.event)
}

// The places of a voice where words are sung, from one event to another, or
// in the whole voice.
export function sungPlaces(
  score: Score,
  voice: VoiceRef,
  range?: { from: EventRef; to: EventRef },
): EventRef[] {
  return placesIn(score, voice)
    .map(({ ref }) => ref)
    .filter(
      (ref) =>
        !range || (!isBefore(ref, range.from) && !isBefore(range.to, ref)),
    )
}

// The place words are sung at next after an event, or before it.
export function sungNeighbour(
  score: Score,
  from: EventRef,
  direction: 1 | -1,
): EventRef | undefined {
  const places = sungPlaces(score, from)
  return direction === 1
    ? places.find((ref) => isBefore(from, ref))
    : places.findLast((ref) => isBefore(ref, from))
}

// The text with underscores put in before a syllable that starts at a
// place in it: after the syllable before or its hyphen, or apart from a
// hyphen that stands alone, which an underscore on it would make two marks.
function withHolds(text: string, at: number, count: number): string {
  const before = text.slice(0, at).trimEnd()
  const isAfterLoneHyphen = /(?:^|\s)-+$/.test(before)
  const holds = (isAfterLoneHyphen ? ' ' : '') + '_'.repeat(count)
  return before + holds + text.slice(before.length)
}

// Puts underscores in a text of verses wherever a syllable would land on
// a note that a slur joins to the one before, so that the syllable before
// is held along the slur, as one is sung. A verse's first syllable has none
// before it to hold, and stays on its note.
export function holdAlongSlurs(
  score: Score,
  places: EventRef[],
  text: string,
): string {
  const [first] = places
  if (!first) return text
  const joined = new Set(
    placesIn(score, first)
      .filter(({ isJoined }) => isJoined)
      .map(({ ref }) => `${ref.measure} ${ref.event}`),
  )
  // How many places in a row, from one on, are joined to the one before.
  const joinedFrom = (index: number) => {
    const rest = places.slice(index)
    const end = rest.findIndex(
      ({ measure, event }) => !joined.has(`${measure} ${event}`),
    )
    return end === -1 ? rest.length : end
  }
  const holds = readVerses(text).flatMap((tokens) => {
    // How many notes the syllables so far have moved the later ones on.
    let moved = 0
    return tokens.flatMap(({ kind, at }, index) => {
      const before = tokens[index - 1]
      if (kind !== 'syllable' || !before || before.kind === 'passed') return []
      const count = joinedFrom(index + moved)
      moved += count
      return count > 0 ? [{ at, count }] : []
    })
  })
  // From the last on, so that what is put in moves none still to be done.
  return holds
    .toReversed()
    .reduce((held, { at, count }) => withHolds(held, at, count), text)
}

function lyricOf(event: Event, verse: number): Lyric | undefined {
  return event.lyrics?.find((lyric) => lyric.verse === verse)
}

// The verses that have words at any of these places.
function versesAt(score: Score, places: EventRef[]): number {
  const verses = places.flatMap(
    (ref) => eventAt(score, ref).lyrics?.map(({ verse }) => verse) ?? [],
  )
  return Math.max(0, ...verses)
}

// One verse's words at these places as text.
function verseText(score: Score, places: Place[], verse: number): string {
  const lyrics = places.map(({ ref }) => lyricOf(eventAt(score, ref), verse))
  const last = lyrics.findLastIndex((lyric) => lyric !== undefined)
  let text = ''
  // Whether the word goes on, and whether anything is being sung.
  let goesOn = false
  let isSinging = false
  lyrics.slice(0, last + 1).forEach((lyric, index) => {
    if (lyric) {
      text += (goesOn || text === '' ? '' : ' ') + written(lyric.text)
      goesOn = lyric.hyphenAfter === true
      if (goesOn) text += '-'
      isSinging = true
    } else if (isSinging && places[index]?.isJoined) {
      text += '_'
    } else {
      text += `${text === '' ? '' : ' '}*`
      goesOn = false
      isSinging = false
    }
  })
  return text === '' ? '*' : text
}

// The words at these places of one voice as text: a verse a paragraph, the
// first verse first. A verse with no words there, before one that has some,
// is a `*`.
export function versesText(score: Score, places: EventRef[]): string {
  const [first] = places
  if (!first) return ''
  const wanted = new Set(
    places.map(({ measure, event }) => `${measure} ${event}`),
  )
  const inVoice = placesIn(score, first).filter(({ ref }) =>
    wanted.has(`${ref.measure} ${ref.event}`),
  )
  return Array.from({ length: versesAt(score, places) }, (_, index) =>
    verseText(score, inVoice, index + 1),
  ).join('\n\n')
}

// Sets the words at these places to the verses read from a text: each
// verse's tokens go on the places in order, one a place, and take the place
// of every word that was there. Tokens past the last place are left out, and
// so are verses and letters past what a file of a score can hold.
export function layVerses(
  score: Score,
  places: EventRef[],
  verses: VerseToken[][],
): Score {
  return produce(score, (draft) => {
    places.forEach((ref, index) => {
      const sung = verses.slice(0, MOST_VERSES)
      const lyrics = sung.flatMap((tokens, verse): Lyric[] => {
        const token = tokens[index]
        if (token?.kind !== 'syllable') return []
        const { hyphenAfter } = token
        const text = token.text.slice(0, LONGEST_TEXT.lyric)
        const lyric = { verse: verse + 1, text }
        return [hyphenAfter ? { ...lyric, hyphenAfter } : lyric]
      })
      const event = eventAt(draft, ref)
      if (lyrics.length > 0) event.lyrics = lyrics
      else delete event.lyrics
    })
  })
}

// Moves one verse's words one place later from a place on, leaving that
// place empty, or one place earlier onto the place before it. Undefined
// when a word would fall off the end, or land on another.
export function shiftVerse(
  score: Score,
  from: EventRef,
  verse: number,
  by: 1 | -1,
): Score | undefined {
  const places = sungPlaces(score, from)
  const start = places.findIndex(
    (ref) => ref.measure === from.measure && ref.event === from.event,
  )
  const lyrics = places.map((ref) => lyricOf(eventAt(score, ref), verse))
  if (start === -1) return undefined
  if (!lyrics.slice(start).some((lyric) => lyric)) return score
  const lost = by === 1 ? lyrics.at(-1) : lyrics[start - 1]
  if (lost || (by === -1 && start === 0)) return undefined
  const moved =
    by === 1
      ? [...lyrics.slice(0, start), undefined, ...lyrics.slice(start, -1)]
      : [...lyrics.slice(0, start - 1), ...lyrics.slice(start), undefined]
  return produce(score, (draft) => {
    places.forEach((ref, index) => {
      const lyric = moved[index]
      if (lyric === lyrics[index]) return
      const event = eventAt(draft, ref)
      const others = (event.lyrics ?? []).filter(
        (other) => other.verse !== verse,
      )
      const sung = [...others, ...(lyric ? [lyric] : [])]
      if (sung.length > 0) {
        event.lyrics = sung.toSorted((a, b) => a.verse - b.verse)
      } else delete event.lyrics
    })
  })
}
