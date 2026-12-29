// The words of a voice's verses as plain text, and that text laid back onto
// the notes. A verse is a run of words: a space ends a word, a hyphen inside
// a word ends a syllable, `_` holds the syllable before for one more note,
// and `*` passes a note with nothing sung. `~` is a space between words under
// one note, and a backslash before a mark makes it a letter. A blank line
// ends a verse; a line break alone is a space.

import { produce, type Draft } from 'immer'
import { LONGEST_TEXT, MOST_VERSES } from './fileValues.ts'
import {
  eventAt,
  type Event,
  type EventRef,
  type Lyric,
  type Score,
  type StaffMeasure,
  type VoiceRef,
} from './model.ts'
import { heldSyllables, sungIn, type VoiceEvent } from './sungPlaces.ts'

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

// A place of a voice where a syllable can be sung, and whether a slur or
// tie joins it to the note before, where a syllable laid from a text is held
// and not sung.
type Place = { ref: EventRef; isJoined: boolean }

function measuresOf(score: Score, voice: VoiceRef): StaffMeasure[] {
  return score.parts[voice.part]?.staves[voice.staff]?.measures ?? []
}

// Where the words of a voice go, in order.
function placesIn(score: Score, voice: VoiceRef): Place[] {
  return sungIn(measuresOf(score, voice), voice.voice).map(
    ({ measure, event, isJoined }) => ({
      ref: { ...voice, measure, event },
      isJoined,
    }),
  )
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

// What a place has of one verse: its syllable, the syllable before held over
// it, or nothing.
type Sung = Lyric | 'held' | undefined

function isSyllable(sung: Sung): sung is Lyric {
  return typeof sung === 'object'
}

function keyOf({ measure, event }: VoiceEvent): string {
  return `${measure} ${event}`
}

// What each place of a voice has of one verse.
function sungOf(score: Score, places: Place[], verse: number): Sung[] {
  const sung: Sung[] = places.map(({ ref }) =>
    lyricOf(eventAt(score, ref), verse),
  )
  const [first] = places
  if (!first) return sung
  const indexes = new Map(places.map(({ ref }, index) => [keyOf(ref), index]))
  const { ref } = first
  for (const { lyric, over } of heldSyllables(
    measuresOf(score, ref),
    ref.voice,
  )) {
    if (lyric.verse !== verse) continue
    for (const place of over) {
      const index = indexes.get(keyOf(place))
      if (index !== undefined) sung[index] = 'held'
    }
  }
  return sung
}

// How many of the places after one its syllable is held over.
function heldAfter(sung: Sung[], index: number): number {
  const end = sung.findIndex((one, at) => at > index && one !== 'held')
  return (end === -1 ? sung.length : end) - index - 1
}

// A place's syllable of one verse, with how long it is held.
function syllableAt(sung: Sung[], index: number): Lyric | undefined {
  const one = sung[index]
  if (!isSyllable(one)) return undefined
  const { verse, text, hyphenAfter } = one
  const heldOver = heldAfter(sung, index)
  return {
    verse,
    text,
    ...(hyphenAfter && { hyphenAfter }),
    ...(heldOver > 0 && { heldOver }),
  }
}

// Sets what each place of a voice has of one verse where that is no longer
// what it had. A syllable is held over the places after it that say so, and
// a place that is held with no syllable before it has nothing.
function setSung(
  draft: Draft<Score>,
  places: Place[],
  was: Sung[],
  now: Sung[],
  verse: number,
): void {
  places.forEach(({ ref }, index) => {
    const before = syllableAt(was, index)
    const after = syllableAt(now, index)
    const isSame =
      before?.text === after?.text &&
      before?.hyphenAfter === after?.hyphenAfter &&
      before?.heldOver === after?.heldOver
    if (isSame) return
    const event = eventAt(draft, ref)
    const others = (event.lyrics ?? []).filter((lyric) => lyric.verse !== verse)
    const lyrics = after
      ? [...others, after].toSorted((a, b) => a.verse - b.verse)
      : others
    if (lyrics.length > 0) event.lyrics = lyrics
    else delete event.lyrics
  })
}

// One verse's words as text, from what each place has of it.
function verseText(sung: Sung[]): string {
  const last = sung.findLastIndex((one) => one !== undefined)
  let text = ''
  // Whether the word goes on.
  let goesOn = false
  for (const one of sung.slice(0, last + 1)) {
    if (one === 'held') {
      text += '_'
    } else if (one) {
      text += (goesOn || text === '' ? '' : ' ') + written(one.text)
      goesOn = one.hyphenAfter === true
      if (goesOn) text += '-'
    } else {
      text += `${text === '' ? '' : ' '}*`
      goesOn = false
    }
  }
  return text === '' ? '*' : text
}

// Which of a voice's places each of these is.
function indexesOf(all: Place[], places: EventRef[]): number[] {
  const indexes = new Map(all.map(({ ref }, index) => [keyOf(ref), index]))
  return places.flatMap((ref) => indexes.get(keyOf(ref)) ?? [])
}

// The words at these places of one voice as text: a verse a paragraph, the
// first verse first. A verse with no words there, before one that has some,
// is a `*`.
export function versesText(score: Score, places: EventRef[]): string {
  const [first] = places
  if (!first) return ''
  const all = placesIn(score, first)
  const wanted = indexesOf(all, places)
  return Array.from({ length: versesAt(score, places) }, (_, index) => {
    const sung = sungOf(score, all, index + 1)
    return verseText(wanted.map((at) => sung[at]))
  }).join('\n\n')
}

// What a place has of a verse by its token of the verse's text.
function sungBy(token: VerseToken | undefined, verse: number): Sung {
  if (token?.kind === 'held') return 'held'
  if (token?.kind !== 'syllable') return undefined
  const { text, hyphenAfter } = token
  const lyric = { verse, text: text.slice(0, LONGEST_TEXT.lyric) }
  return hyphenAfter ? { ...lyric, hyphenAfter } : lyric
}

// Sets the words at these places to the verses read from a text: each
// verse's tokens go on the places in order, one a place, and take the place
// of every word that was there. A syllable is held over the places after it
// that are held, those after the last of these places too. Tokens past the
// last place are left out, and so are verses and letters past what a file of
// a score can hold.
export function layVerses(
  score: Score,
  places: EventRef[],
  verses: VerseToken[][],
): Score {
  const [first] = places
  if (!first) return score
  const all = placesIn(score, first)
  const wanted = indexesOf(all, places)
  const count = Math.min(
    Math.max(verses.length, versesAt(score, places)),
    MOST_VERSES,
  )
  return produce(score, (draft) => {
    for (let verse = 1; verse <= count; verse += 1) {
      const was = sungOf(score, all, verse)
      const now = [...was]
      const tokens = verses[verse - 1] ?? []
      wanted.forEach((at, index) => {
        now[at] = sungBy(tokens[index], verse)
      })
      setSung(draft, all, was, now, verse)
    }
  })
}

// Moves one verse's words one place later from a place on, leaving that
// place empty, or one place earlier onto the place before it. A syllable
// held over that place is held one place more, or one less. Undefined when a
// word would fall off the end, or land on another.
export function shiftVerse(
  score: Score,
  from: EventRef,
  verse: number,
  by: 1 | -1,
): Score | undefined {
  const places = placesIn(score, from)
  const start = places.findIndex(
    ({ ref }) => ref.measure === from.measure && ref.event === from.event,
  )
  if (start === -1) return undefined
  const was = sungOf(score, places, verse)
  if (!was.slice(start).some(isSyllable)) return score
  const lost = by === 1 ? was.at(-1) : was[start - 1]
  if (isSyllable(lost) || (by === -1 && start === 0)) return undefined
  const opened: Sung = was[start] === 'held' ? 'held' : undefined
  const now =
    by === 1
      ? [...was.slice(0, start), opened, ...was.slice(start, -1)]
      : [...was.slice(0, start - 1), ...was.slice(start), undefined]
  return produce(score, (draft) => setSung(draft, places, was, now, verse))
}
