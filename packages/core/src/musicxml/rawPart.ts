// A part as its measures are read, before its voices are sorted out: what
// the readers write into and `assembleStaves` makes staves of.

import type {
  Clef,
  Duration,
  Dynamic,
  Event,
  Hairpin,
  Instrument,
  KeySignature,
  Note,
  MeasureMeta,
  NoteValue,
  OctaveLineKind,
} from '../model.ts'
import type { Interval } from '../pitch.ts'
import type { TabPosition } from '../neck.ts'
import { checkMeasureLength, type ScoreLength } from './limits.ts'
import type { WaitingGrace } from './readGrace.ts'
import type { RawLegato } from './readLegato.ts'
import type { SlashStyle } from './readSlash.ts'
import type { Reporter } from './report.ts'

// One note, chord, or rest of the file. Ticks are counted from the start
// of the measure, and are not rounded.
export type RawEvent = {
  voice: string
  start: number
  end: number
  event: Event
  // The note values it is written in: several when the file's length is
  // no single one, tied together.
  durations: Duration[]
  // A rest that the file does not show.
  isHidden: boolean
  // Which way its stem is printed, or that it has none, where the file says.
  stem: 'up' | 'down' | 'none' | undefined
  // How large the head of each of its notes is printed, as a share of the
  // usual size.
  headSizes: Map<Note, number>
  // Whether the longest of its beams starts, goes on, or ends at it, where
  // the file has it under one.
  beam: 'begin' | 'continue' | 'end' | undefined
}

// A dynamic or a chord symbol, which the file places at a time and the
// model on an event.
export type Marking = {
  staff: number
  tick: number
  voice?: string
} & (
  | { field: 'dynamic'; value: Dynamic }
  | { field: 'chordSymbol'; value: string }
  | { field: 'words'; value: string; below: boolean }
)

// Where a pedal or a hairpin starts or stops, which the file places at a
// time and the model on the events it runs from and to. `number` tells apart
// the hairpins, or the octave lines, that a file has open at once.
type RunPlace = { staff: number; tick: number; voice?: string }
export type HairpinMark = RunPlace & { number: string } & (
    | { type: 'start'; hairpin: Hairpin }
    | { type: 'stop' }
  )
export type PedalMark = RunPlace & { type: 'start' | 'stop' }
export type OctaveLineMark = RunPlace & { number: string } &
  // A line the file wrote as a word, with its notes where they are
  // printed and not where they sound.
  (
    | { type: 'start'; kind: OctaveLineKind; isWrittenUnder?: true }
    | { type: 'stop' }
  )

// Where a tablature staff has a note, at its sounding pitch.
export type FrettedNote = TabPosition & { start: number; midi: number }

export type RawMeasure = {
  // The events of each kept staff, all its voices together.
  staves: RawEvent[][]
  markings: Marking[]
  hairpins: HairpinMark[]
  pedals: PedalMark[]
  octaveLines: OctaveLineMark[]
  // The notes of the part's tablature staves.
  fretted: FrettedNote[]
  // The clefs its staves are given, each from a tick on.
  clefs: { staff: number; tick: number; clef: Clef }[]
  // What this part says about the measure for every part.
  meta: Partial<MeasureMeta>
  // The latest time the file reaches in it, in empty time or in notes.
  end: number
  // How often the repeat that ends here says it is played.
  repeatTimes: number | undefined
}

// A slur's ends are undefined where they are on a note that was dropped,
// or are missing.
export type RawSlur = {
  from: RawEvent | undefined
  to: RawEvent | undefined
  measure: number
}

// A syllable the file says is held, from the note it is sung on. `to` is the
// note the file ends its line on, and undefined where it names none.
export type RawHold = {
  from: RawEvent
  verse: number
  to: RawEvent | undefined
}

export type RawPart = {
  measures: RawMeasure[]
  slurs: RawSlur[]
  // The hammer-ons, pull-offs, and slides of a guitar.
  legatos: RawLegato[]
  holds: RawHold[]
  // Whether the file is from a program that stops an octave line before the
  // last note under it and not after it.
  octaveLinesStopEarly: boolean
  // The size of the file's music font, in points.
  musicFont: number
}

// Where reading stands in a part.
export type PartReader = RawPart & {
  reporter: Reporter
  length: ScoreLength
  instrument: Instrument
  // Undefined for an empty staff the file has not.
  staffNumbers: number[]
  // The tablature staves, which are not kept as staves of their own.
  tabStaffNumbers: number[]
  writtenKeys: KeySignature[]
  transposition: Interval
  ticksPerDivision: number
  openSlurs: Map<string, RawSlur>
  openLegatos: Map<string, RawLegato>
  // The held syllable of each voice and verse that no line's end or later
  // syllable has followed yet.
  openHolds: Map<string, RawHold>
  ending: number[] | undefined
  // The staves that are in slash notation where reading stands.
  slashStyles: Map<number, SlashStyle>
}

// A clef, key, or time, which takes effect in a measure from a tick on.
type Change = {
  tick: number
  apply: (measure: RawMeasure, tick: number) => void
  // For a key or a time, which the model holds only at a barline: reports
  // one with notes before and after it in its measure.
  reportInside?: () => void
}

// Where reading stands in a measure.
export type MeasureReader = {
  part: PartReader
  index: number
  raw: RawMeasure
  position: number
  // The latest time any voice has reached.
  end: number
  // Where the last note that isn't in a chord with another started.
  lastStart: number
  // Whether the last note that started a chord is one of the two notes of
  // a tremolo between them, as the rest of its chord then is.
  chordIsInTremolo: boolean
  changes: Change[]
  // In quarter notes a minute, with the note the page gives each in. One that
  // is not printed is only for how a program plays the file.
  tempos: {
    tick: number
    value: number
    beat?: NoteValue
    isPrinted: boolean
  }[]
  // The words printed over the measure that say its speed.
  tempoWords: { tick: number; words: string }[]
  // The segno and coda signs that no `sound` explains, and the words of
  // jumps, which may have such a sign printed as a part of them.
  signs: { tick: number; name: 'segno' | 'coda' }[]
  jumpWords: { tick: number; said: Partial<MeasureMeta> }[]
  // Slurs that stop in this measure on a staff the file writes before the
  // one they start on, by number.
  earlySlurStops: Map<string, RawSlur>
  // The small notes read in each voice, by its number, that wait for the
  // note they lead to.
  grace: Map<string, WaitingGrace>
}

// Moves the time at which the next element applies.
export function moveTo(reader: MeasureReader, position: number): void {
  checkMeasureLength(position, reader.index)
  reader.part.length.add(Math.max(0, position - reader.position))
  reader.position = Math.max(0, position)
  reader.end = Math.max(reader.end, reader.position)
}

// The kept staff an element belongs to, or undefined when its staff is
// dropped.
export function staffIndex(
  reader: PartReader,
  number: number | undefined,
): number | undefined {
  const index = reader.staffNumbers.indexOf(number ?? 1)
  return index >= 0 ? index : undefined
}

// The marks of one kind in the order of their time, and one that stops before
// one that starts where it does: a file writes its voices one after another.
export function inOrder<Kind extends 'hairpins' | 'pedals' | 'octaveLines'>(
  part: RawPart,
  kind: Kind,
): (RawMeasure[Kind][number] & { measure: number })[] {
  const isStart = ({ type }: { type: string }) => Number(type === 'start')
  return part.measures.flatMap((raw, measure) =>
    raw[kind]
      .map((mark) => ({ ...mark, measure }))
      .toSorted((a, b) => a.tick - b.tick || isStart(a) - isStart(b)),
  )
}
