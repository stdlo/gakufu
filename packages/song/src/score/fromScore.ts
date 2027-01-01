// The chord names and the words of a score as a song: a section at each
// rehearsal mark, once for each verse, in the lines the page has.

import {
  beatOf,
  eventStarts,
  quartersIn,
  type MeasureMeta,
  type Part,
  type Score,
  type Voice,
} from '@gakufu/core'
import {
  plainLine,
  typedLines,
  type TimeSignature,
} from '@gakufu/core/chordText'
import { slotStarts } from '@gakufu/core/chordTiming'
import { checkedSong, LEAST, MOST } from '../checked.ts'
import { isChordName } from '../chordNames.ts'
import {
  SongError,
  type Line,
  type PlacedChord,
  type PlacedText,
  type Section,
  type Song,
} from '../song.ts'
import { createTeller, type Teller, type Told } from '../told.ts'

// How many measures are taken for a line where the score says nothing of it.
const MEASURES_IN_LINE = 4

type Named = { tick: number; name: string }
type Sung = { tick: number; text: string; goesOn: boolean; verse: number }

// What a measure of the score has for a song.
type Measure = { chords: Named[]; sung: Sung[] }

// From one measure to another, which is not in it.
type Range = { from: number; to: number }

function voicesAt({ staves }: Part, measure: number): Voice[] {
  return staves.flatMap(({ measures }) => measures[measure]?.voices ?? [])
}

function chordsAt(part: Part, measure: number): Named[] {
  const names = new Map<number, string>()
  for (const voice of voicesAt(part, measure)) {
    const starts = eventStarts(voice)
    voice.events.forEach(({ chordSymbol }, index) => {
      const tick = starts[index] ?? 0
      if (chordSymbol && !names.has(tick)) names.set(tick, chordSymbol)
    })
  }
  return [...names]
    .map(([tick, name]) => ({ tick, name }))
    .toSorted((one, other) => one.tick - other.tick)
}

// Words on one line, for a score's may have a line's end in them.
function onOneLine(text: string): string {
  return plainLine(typedLines(text).join(' '))
}

// Two voices of a part may sing the same verse, and the first one's words are
// taken.
function sungAt(part: Part, measure: number): Sung[] {
  const sung = voicesAt(part, measure).flatMap((voice, order) => {
    const starts = eventStarts(voice)
    return voice.events.flatMap(({ lyrics = [] }, index) =>
      lyrics.map(({ text, verse, hyphenAfter = false }) => ({
        tick: starts[index] ?? 0,
        text: onOneLine(text),
        goesOn: hyphenAfter,
        verse,
        order,
      })),
    )
  })
  const voiceOf = (verse: number) =>
    sung.find((syllable) => syllable.verse === verse)?.order
  return sung.filter(({ verse, order }) => order === voiceOf(verse))
}

// How many of something each part has, and the part with the most.
function partWithMost(parts: Part[], count: (part: Part) => number): Part {
  const [first, ...others] = parts
  if (!first) throw new SongError('This score has no parts.')
  return others.reduce(
    (most, part) => (count(part) > count(most) ? part : most),
    first,
  )
}

function countIn(part: Part, of: (measure: number) => unknown[]): number {
  const measures = part.staves[0]?.measures ?? []
  return measures.reduce((sum, _, measure) => sum + of(measure).length, 0)
}

function rangesFrom(starts: number[], { from, to }: Range): Range[] {
  const inside = [from, ...starts.filter((start) => start > from && start < to)]
  return inside.map((start, index) => ({
    from: start,
    to: inside[index + 1] ?? to,
  }))
}

// The lines of a section: as the page has them, or every so many measures.
function linesOf(measures: MeasureMeta[], range: Range): Range[] {
  const isPrinted = measures.some(({ starts }) => starts !== undefined)
  const starts = measures.flatMap(({ starts: start }, index) => {
    const isStart = isPrinted
      ? start !== undefined
      : (index - range.from) % MEASURES_IN_LINE === 0
    return isStart ? [index] : []
  })
  return rangesFrom(starts, range)
}

type Marks = { chords: PlacedChord[]; over: PlacedText[] }

function placeName(marks: Marks, at: number, written: string): void {
  const name = onOneLine(written).trim()
  if (isChordName(name)) marks.chords.push({ at, name })
  else if (name) marks.over.push({ at, text: name })
}

const HOW_LONG = 'How long some chords are held'

// Whether each measure has one chord, from its start: words with chords over
// them are played so, a measure for each chord.
function isChordAMeasure(measures: Measure[]): boolean {
  return measures.every(
    ({ chords: [first, ...others] }) =>
      first?.tick === 0 && others.length === 0,
  )
}

// A line of a verse, each chord over the syllable sung with it, or after the
// one before where none is.
function wordsOf(measures: Measure[], verse: number): Line {
  const marks: Marks = { chords: [], over: [] }
  let text = ''
  let isInWord = false
  for (const { chords, sung } of measures) {
    const words = sung.filter((syllable) => syllable.verse === verse)
    const ticks = [...chords, ...words].map(({ tick }) => tick)
    const inOrder = [...new Set(ticks)].toSorted((one, other) => one - other)
    for (const at of inOrder) {
      const named = chords.filter(({ tick }) => tick === at)
      const syllables = words.filter(({ tick }) => tick === at)
      if (syllables.length > 0 && text && !isInWord) text += ' '
      // Two chords with no word between them stand beside each other.
      const last = marks.chords.at(-1)
      if (syllables.length === 0 && last?.at === text.length) {
        text += ' '.repeat(last.name.length + 1)
      }
      for (const { name } of named) placeName(marks, text.length, name)
      for (const syllable of syllables) {
        text += syllable.text
        isInWord = syllable.goesOn
      }
    }
  }
  const { chords, over } = marks
  return { kind: 'words', text, chords, ...(over.length > 0 && { over }) }
}

const HELD = '.'

// The most even steps a measure is written in, for a chord to stand on one.
const MOST_STEPS = 8

// The fewest even steps of a measure that each of some chords starts on one of,
// as the ticks they start at, or nothing where one is between any.
function stepsUnder(
  chords: Named[],
  time: TimeSignature,
): number[] | undefined {
  return Array.from({ length: MOST_STEPS }, (_, index) =>
    slotStarts(
      Array.from({ length: index + 1 }, () => ({})),
      time,
    ),
  ).find((starts) => chords.every(({ tick }) => starts.includes(tick)))
}

// A line of chords alone, in the measures the score has. A chord goes on
// through each step and each measure with a "." in it.
function barsOf(
  measures: Measure[],
  time: TimeSignature,
  { tell }: Teller,
): Line {
  const chords: PlacedChord[] = []
  let text = '|'
  for (const measure of measures) {
    const names = measure.chords.map(({ tick, name }) => ({
      tick,
      name: onOneLine(name).trim(),
    }))
    const named = names.filter(({ name }) => isChordName(name))
    const steps = stepsUnder(named, time)
    if (!steps) tell(HOW_LONG)
    const held = (steps ?? [])
      .filter((step) => !named.some(({ tick }) => tick === step))
      .map((tick) => ({ tick, name: HELD }))
    text += ' '
    for (const { name } of [...names, ...held].toSorted(
      (one, other) => one.tick - other.tick,
    )) {
      if (isChordName(name)) chords.push({ at: text.length, name })
      else text += name
      text += ' '
    }
    text += '|'
  }
  return { kind: 'chords', text, chords }
}

// The name of the section a verse makes at a rehearsal mark.
function nameOf(
  mark: string | undefined,
  verse: number,
  isOneOfSeveral: boolean,
): string | undefined {
  if (!isOneOfSeveral) return mark
  return mark ? `${mark}, verse ${verse}` : `Verse ${verse}`
}

function sectionsAt(
  range: Range,
  lines: Range[],
  measures: Measure[],
  mark: string | undefined,
  time: TimeSignature,
  teller: Teller,
): Section[] {
  const sung = measures.slice(range.from, range.to).flatMap((one) => one.sung)
  const verses = [...new Set(sung.map(({ verse }) => verse))].toSorted(
    (one, other) => one - other,
  )
  // A measure with no chord named in it is one that the last chord is held
  // through, where there are any.
  const hasChords = measures.some(({ chords }) => chords.length > 0)
  const played = lines
    .map(({ from, to }) => measures.slice(from, to))
    .filter((line) => hasChords || line.some((one) => one.sung.length > 0))
  if (played.length === 0) return []
  return (verses.length > 0 ? verses : [undefined]).map((verse): Section => {
    const name =
      verse === undefined ? mark : nameOf(mark, verse, verses.length > 1)
    return {
      ...(name && { name }),
      lines: played.flatMap((line) => {
        const isSung = line.some((one) =>
          one.sung.some((syllable) => syllable.verse === verse),
        )
        if (verse === undefined || !isSung) {
          return hasChords ? [barsOf(line, time, teller)] : []
        }
        if (hasChords && !isChordAMeasure(line)) teller.tell(HOW_LONG)
        return [wordsOf(line, verse)]
      }),
    }
  })
}

function tellOfTheRest(
  { parts, measures }: Score,
  used: Set<Part>,
  { tell }: Teller,
): void {
  const has = (test: (meta: MeasureMeta) => unknown) => measures.some(test)
  const hasNotes = parts.some(({ staves }) =>
    staves.some((staff) =>
      staff.measures.some(({ voices }) =>
        voices.some(({ events }) => events.some(({ notes }) => notes.length)),
      ),
    ),
  )
  if (hasNotes) tell('The notes')
  if (
    has(
      ({ repeatStart, repeatEnd, ending, jump }) =>
        repeatStart || repeatEnd || ending || jump,
    )
  ) {
    tell('Repeats, endings, and jumps: each measure is written once')
  }
  const [first] = measures
  const changes = (of: (meta: MeasureMeta) => unknown) =>
    new Set(measures.map((meta) => JSON.stringify(of(meta)))).size > 1
  if (changes(({ key }) => key)) tell('Changes of key after the first measure')
  if (changes(({ time }) => time)) {
    tell('Changes of time signature after the first measure')
  }
  if (measures.slice(1).some(({ tempo }) => tempo && tempo !== first?.tempo)) {
    tell('Changes of tempo after the first measure')
  }
  for (const part of parts) {
    const hasMore =
      countIn(part, (measure) => [
        ...chordsAt(part, measure),
        ...sungAt(part, measure),
      ]) > 0
    if (!used.has(part) && hasMore) tell('Words and chord names of other parts')
  }
}

// A score's tempo, which is in quarter notes, in beats of its time. One that is
// faster or slower than a song's may be is the nearest that one is.
function beatsAMinute(tempo: number, time: TimeSignature): number {
  const beats = tempo / quartersIn(beatOf(time))
  return Math.min(Math.max(beats, LEAST.tempo), MOST.tempo)
}

// A song with the words and the chord names of a score, and what of the score
// no song has. One with neither is refused with a `SongError`.
export function songFromScore(
  score: Score,
  id: string,
): { song: Song; told: Told[] } {
  const { parts, measures, title, composer } = score
  const named = partWithMost(parts, (part) =>
    countIn(part, (measure) => chordsAt(part, measure)),
  )
  const singing = partWithMost(parts, (part) =>
    countIn(part, (measure) => sungAt(part, measure)),
  )
  const read = measures.map((_, index): Measure => ({
    chords: chordsAt(named, index),
    sung: sungAt(singing, index),
  }))
  const isEmpty = read.every(
    ({ chords, sung }) => chords.length === 0 && sung.length === 0,
  )
  const [start] = measures
  if (isEmpty || !start) {
    throw new SongError('This score has no words and no chord names.')
  }
  const teller = createTeller()
  tellOfTheRest(score, new Set([named, singing]), teller)
  const marked = measures.flatMap(({ rehearsal }, index) =>
    rehearsal ? [index] : [],
  )
  const sections = rangesFrom(marked, { from: 0, to: measures.length }).flatMap(
    (range) =>
      sectionsAt(
        range,
        linesOf(measures, range),
        read,
        measures[range.from]?.rehearsal,
        start.time,
        teller,
      ),
  )
  const song = checkedSong(
    {
      title,
      artist: composer,
      key: start.key,
      time: start.time,
      tempo: start.tempo && beatsAMinute(start.tempo, start.time),
      capo: named.capo,
      tuning: named.tuning,
      sections,
    },
    id,
  )
  return { song, told: teller.told }
}
