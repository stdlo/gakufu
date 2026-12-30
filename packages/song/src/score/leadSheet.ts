// A song as a lead sheet: its words and chord names in measures over rests,
// where a melody is to be written, and the chords strummed where the song says
// in what rhythm. The measures are a guess, as those of any chord sheet are.

import {
  STANDARD_GUITAR_TUNING,
  type Mark,
  type SheetLine,
} from '@gakufu/core/chordText'
import {
  writeLeadSheet,
  type Step,
  type Stretch,
  type StrumRhythm,
} from '@gakufu/core/leadSheet'
import { TICKS_PER_QUARTER, type ImportReport, type Score } from '@gakufu/core'
import { chordShapes, chordTones } from '@gakufu/theory'
import { chordRows } from '../read/riffs.ts'
import { orSongError } from '../refusals.ts'
import { sectionPlayed } from '../sections.ts'
import {
  SongError,
  type ChordsLine,
  type Line,
  type Section,
  type Song,
  type WordsLine,
} from '../song.ts'
import {
  stepsInQuarter,
  strumFor,
  timeOf,
  type Stroke,
  type StrumPattern,
} from '../strum.ts'
import { createTeller, type Teller } from '../told.ts'

const STEPS: Record<Exclude<Stroke, object>, Step> = {
  down: 'struck',
  downAccented: 'accented',
  up: 'struck',
  upAccented: 'accented',
  // The score has no sign for a strum on damped strings.
  downMuted: 'stopped',
  upMuted: 'stopped',
  muted: 'stopped',
  ring: 'ringing',
  rest: 'stopped',
}

function rhythmOf(pattern: StrumPattern, { tell }: Teller): StrumRhythm {
  const steps = pattern.strokes.map((stroke) => {
    if (typeof stroke === 'object') {
      tell('Strokes of the strum pattern that are not known')
      return 'ringing'
    }
    if (/muted/i.test(stroke)) tell('Strums on damped strings, left silent')
    return STEPS[stroke]
  })
  return { steps, ticks: TICKS_PER_QUARTER / stepsInQuarter(pattern) }
}

function sheetLine(
  kind: SheetLine['kind'],
  text: string,
  chords?: SheetLine['chords'],
): SheetLine {
  return { kind, text, chords, section: undefined, repeatCounts: 0 }
}

const BAR = /^:?\|[|:.]*$/

// What stands beside the chords, as the marks of a line of them.
function markOf(text: string, column: number): Mark | undefined {
  if (BAR.test(text)) return { kind: 'bar', column, width: text.length }
  if (text === '%') return { kind: 'again', column }
  return text === '.' || text === '/' ? { kind: 'beat', column } : undefined
}

function chordLine(
  chords: { at: number; name: string }[],
  others: { at: number; text: string }[],
): SheetLine {
  const marks = others.map(({ at, text }) => markOf(text, at))
  const named = chords.map(({ at, name }): Mark => ({
    kind: 'chord',
    column: at,
    width: name.length,
    name,
  }))
  const known = marks.filter((mark) => mark !== undefined)
  return sheetLine('chords', '', {
    marks: [...known, ...named].toSorted(
      (one, other) => one.column - other.column,
    ),
    repeatSigns: others.filter(({ text }) => /^:?\|.*:|^:\|/.test(text)).length,
    strays: others.length - known.length,
  })
}

// Letters of a script that is written with no spaces between its words.
const UNSPACED =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}ー]/u

// A line of words with a space before each chord that is inside a run of letters
// with none, so that the words after it are sung to it.
function spaced(line: WordsLine): WordsLine {
  const { text, chords, over = [] } = line
  const cuts = chords
    .map(({ at }) => at)
    .filter(
      (at, index, all) =>
        all.indexOf(at) === index &&
        UNSPACED.test(text.slice(0, at).slice(-1)) &&
        UNSPACED.test(text.slice(at, at + 1)),
    )
  const moved = (at: number) => at + cuts.filter((cut) => cut <= at).length
  const pieces = [0, ...cuts].map((from, index) =>
    text.slice(from, cuts[index]),
  )
  return {
    ...line,
    text: pieces.join(' '),
    chords: chords.map((chord) => ({ ...chord, at: moved(chord.at) })),
    over: over.map((other) => ({ ...other, at: moved(other.at) })),
  }
}

function linesOfWords(line: WordsLine): SheetLine[] {
  const { text, chords, over = [] } = spaced(line)
  const words = sheetLine('words', text)
  if (chords.length === 0) return [words]
  return [chordLine(chords, over), ...(text.trim() ? [words] : [])]
}

// A line of chords as it is typed, with each chord in its place.
function lineOfChords({ text, chords }: ChordsLine): SheetLine {
  const widthBefore = (at: number) =>
    chords
      .filter((chord) => chord.at <= at)
      .reduce((sum, { name }) => sum + name.length, 0)
  const others = Array.from(
    text.matchAll(/\([^()]*\)|:?\|[|:.]*|[^\s|]+/g),
    ({ 0: typed, index }) => ({ at: index + widthBefore(index), text: typed }),
  )
  let before = 0
  const placed = chords.map(({ at, name }) => {
    const chord = { at: at + before, name }
    before += name.length
    return chord
  })
  return chordLine(placed, others)
}

function sheetLines(line: Line, { tell }: Teller): SheetLine[] {
  switch (line.kind) {
    case 'words':
    case 'chords': {
      const lines =
        line.kind === 'words' ? linesOfWords(line) : [lineOfChords(line)]
      return Array.from({ length: line.times ?? 1 }, () => lines).flat()
    }
    case 'riff':
      tell('Riffs of tab, each of which can be made a score of its own')
      return chordRows(line.text).map(({ line: row }) => row.read)
    case 'remark':
      tell('Remarks')
      return []
    case 'blank':
      return [sheetLine('blank', '')]
  }
}

// Lines, words, and chords, each as often as it is played. A score that holds
// 10,000 measures has room for less.
const MOST_WRITTEN = 100_000

function sizeOf(line: Line): number {
  if (line.kind === 'blank') return 1
  const words = line.text.match(/\S+/g)?.length ?? 0
  const isPlayed = line.kind === 'words' || line.kind === 'chords'
  return isPlayed
    ? (1 + words + line.chords.length) * (line.times ?? 1)
    : 1 + words
}

// Refuses a song whose repeats would take too long to write out, before any is.
function checkSize(song: Song): void {
  const sizes = new Map<Section, number>()
  let written = 0
  for (const [index, { times = 1 }] of song.sections.entries()) {
    const played = sectionPlayed(song, index)
    const size =
      sizes.get(played) ??
      played.lines.reduce((sum, line) => sum + sizeOf(line), 0)
    sizes.set(played, size)
    written += size * times
  }
  if (written > MOST_WRITTEN) {
    throw new SongError(
      'With its repeats written out, this is too long for a score.',
    )
  }
}

export function leadSheetFromSong(
  song: Song,
  id: string,
): { score: Score; report: ImportReport } {
  const { title, artist, key, capo = 0, sections, strums = [] } = song
  const { tuning = STANDARD_GUITAR_TUNING, shapes = [] } = song
  checkSize(song)
  const teller = createTeller()
  const rhythms = new Map(
    strums.map((pattern) => [pattern, rhythmOf(pattern, teller)]),
  )
  if (strums.length > 0) teller.tell('Which way each strum goes, down or up')
  const stretches = sections.flatMap((section, index): Stretch[] => {
    const lines = sectionPlayed(song, index).lines.flatMap((line) =>
      sheetLines(line, teller),
    )
    if (!lines.some(({ kind }) => kind !== 'blank')) {
      const { name } = section
      if (name) teller.tell(`Section “${name}”, which has no words or chords`)
      return []
    }
    const pattern = strumFor(song, section)
    const rhythm = pattern && rhythms.get(pattern)
    // Played again, it is written out again, and named once.
    return Array.from({ length: section.times ?? 1 }, (_, time) => ({
      name: time === 0 ? section.name : undefined,
      lines,
      rhythm,
    }))
  })
  const { score, report } = orSongError(() =>
    writeLeadSheet(
      {
        id,
        title,
        composer: artist,
        key,
        time: timeOf(song),
        tempo: song.tempo ?? strums.find(({ tempo }) => tempo)?.tempo,
        guitar: { tuning: [...tuning], capo },
        stretches,
        shapes: shapes.map(({ name, frets }) => ({
          name,
          written: frets.map((fret) => fret ?? 'x').join(' '),
          frets: frets.map((fret) => fret ?? undefined),
        })),
      },
      chordTones,
      chordShapes,
      false,
    ),
  )
  const left = teller.told.map(({ what, count }) => ({
    what,
    count,
    outcome: 'dropped' as const,
    firstMeasure: 0,
  }))
  return { score, report: { items: [...report.items, ...left] } }
}
