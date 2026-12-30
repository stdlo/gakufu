// How much room a staff needs above and below its five lines on one
// system, and the lines its text sits on, worked out from the notes
// alone so a system's height is known before it is drawn.

import {
  clefsOfEvents,
  durationTicks,
  octaveLineSide,
  slashLine,
  staffLine,
  TICKS_PER_QUARTER,
  type MeasureMeta,
  type OctaveLine,
  type Side,
  type StaffMeasure,
  type TimeSignature,
  type Voice,
  voicesIn,
} from '@gakufu/core'
import { beamGoesUp, beamRuns } from './beams.ts'
import type { TextRows } from './engrave.ts'
import { lyricRows } from './lyrics.ts'
import { changeWords, hasSigns } from './signWords.ts'
import { mostNames } from './underNotes.ts'

// One staff space in drawing units; VexFlow's staff lines are 10 apart.
export const SPACE = 10

// From one row of words to the next, of one verse or of two.
export const VERSE_STEP = 1.8
// From one name of a chord's notes to the next.
export const NAME_STEP = 1.4
const FINGERING_HEIGHT = 5.6
// How far under a staff's notes the pedal's line runs, and the room the
// line and its hooks take there, in spaces.
const PEDAL_LINE = 3
// The height of a segno or a coda sign over the line its words are on.
const SIGNS_ROOM = 3.6
const PEDAL_ROOM = 2.2
// The room the first row of words at the notes takes, over a staff or under it,
// and each row after it, in spaces.
const WORDS_ROOM = 2.2
export const WORDS_STEP = 1.8
// How far a stem reaches from its note's head, in half spaces.
const STEM = 7
// How much further one reaches that starts at the end of a slash.
const SLASH_STEM = 2
// An octave line's number and hook both reach from it back toward the
// staff, the number this far and the hook this far, and keep this far from
// what is nearest the staff on their side: all in spaces.
export const OCTAVE_NUMBER = 1.5
export const OCTAVE_LINE_HOOK = 1
const OCTAVE_LINE_GAP = 0.7
// How far a head reaches over and under the line or space it is on.
const HALF_HEAD = 0.5

// An octave line's part on a system, and how far out from its staff it
// runs there, in spaces from the staff's line on the line's side.
export type OctaveLineRow = { line: OctaveLine; reach: number }

export type StaffRows = {
  // Drawing units from the top line up, and from the bottom line down.
  above: number
  below: number
  // How many verses are sung to it.
  verses: number
  text: TextRows
  octaveLines: OctaveLineRow[]
}

// What decides a staff's text besides its notes.
export type StaffPlace = {
  isTop: boolean
  // The lower staff of a piano.
  isLower: boolean
  // It has a line over it with a guitar's tuning and capo.
  hasSetup: boolean
  // The learner's rows shown under it.
  hasNoteNames: boolean
  hasFingerings: boolean
  // A hairpin runs along it, and the pedal's line under it.
  hasHairpin?: boolean
  hasPedal?: boolean
}

// How far below the staff's top line the notes or the slash of each event of
// a voice are drawn, in half spaces, each note under the clef in force where
// its event starts.
function linesOfVoice(measure: StaffMeasure, voice: Voice): number[][] {
  const clefs = clefsOfEvents(measure, voice)
  const place = measure.voices.indexOf(voice)
  return voice.events.map(({ notes, slash }, event) =>
    slash
      ? [slashLine(place, voicesIn(measure))]
      : notes.map((note) => staffLine(clefs[event] ?? measure.clef, note)),
  )
}

function hasSlashStem({ voices }: StaffMeasure): boolean {
  return voices.some(({ events }) =>
    events.some(({ slash }) => slash === 'rhythm'),
  )
}

// The lowest a measure's stems may reach, in half spaces from the top line:
// a second voice's go down, and so do those under a beam with a note above
// the middle line.
function lowestStem(measure: StaffMeasure): number {
  const [first, lower] = measure.voices
  const second = lower ? linesOfVoice(measure, lower).flat() : []
  const beamed = first
    ? linesOfVoice(measure, first).flatMap((lines, event) => {
        const duration = first.events[event]?.duration
        const isShort =
          duration !== undefined && durationTicks(duration) < TICKS_PER_QUARTER
        return isShort ? lines : []
      })
    : []
  const turned = beamed.some((line) => line <= 4) ? beamed : []
  return Math.max(...second, ...turned) + STEM
}

// How far the stems of a measure reach out of the staff on a side, in half
// spaces out from its line there. The notes under one beam all have their
// stems the way most of them lie from the middle line, and end at the beam,
// past the outermost of them. With two voices the first has its stems up
// and the second down.
function stemsReach(
  measure: StaffMeasure,
  time: TimeSignature,
  side: Side,
): number {
  const ends = measure.voices.flatMap((voice, index) => {
    const lines = linesOfVoice(measure, voice)
    const beamed = beamRuns(voice, time)
    const alone = voice.events.flatMap(({ duration, slash }, event) => {
      const isBeamed = beamed.some(
        ({ from, to }) => event >= from && event < to,
      )
      const isStemless = duration.base === 'whole' || slash === 'beat'
      return isStemless || isBeamed ? [] : [{ from: event, to: event + 1 }]
    })
    const goesUp = (stemmed: number[]) =>
      voicesIn(measure) > 1 ? index === 0 : beamGoesUp(stemmed)
    return [...beamed, ...alone].flatMap(({ from, to }) => {
      const stemmed = lines.slice(from, to).flat()
      const isHere =
        stemmed.length > 0 && goesUp(stemmed) === (side === 'above')
      if (!isHere) return []
      const hasSlash = voice.events.slice(from, to).some(({ slash }) => slash)
      const stem = STEM + (hasSlash ? SLASH_STEM : 0)
      return side === 'above'
        ? [stem - Math.min(...stemmed)]
        : [Math.max(...stemmed) - 8 + stem]
    })
  })
  return Math.max(0, ...ends)
}

// Every system is planned at each change to the score, and nearly all of its
// measures are the same objects as before, so theirs is not worked out again.
const reaches = new WeakMap<
  StaffMeasure,
  { time: TimeSignature; reach: Record<Side, number> }
>()

function stemsPast(
  measure: StaffMeasure,
  { time }: MeasureMeta,
  side: Side,
): number {
  const kept = reaches.get(measure)
  if (kept?.time === time) return kept.reach[side]
  const reach = {
    above: stemsReach(measure, time, 'above'),
    below: stemsReach(measure, time, 'below'),
  }
  reaches.set(measure, { time, reach })
  return reach[side]
}

// How far out from a staff an octave line runs on a side over these
// measures, in spaces from the staff's line there: clear of their heads and
// stems, and of the marks, tuplets, and curves that reach `shapes` far.
export function octaveLineReach(
  measures: StaffMeasure[],
  metas: MeasureMeta[],
  side: Side,
  shapes: number,
): number {
  const heads = measures.flatMap((measure) =>
    measure.voices.flatMap((voice) =>
      linesOfVoice(measure, voice)
        .flat()
        .map((line) => (side === 'above' ? -line : line - 8) / 2 + HALF_HEAD),
    ),
  )
  const stems = measures.map((measure, index) => {
    const meta = metas[index]
    return meta ? stemsPast(measure, meta, side) / 2 : 0
  })
  return (
    Math.max(0, shapes, ...heads, ...stems) +
    OCTAVE_LINE_GAP +
    Math.max(OCTAVE_NUMBER, OCTAVE_LINE_HOOK)
  )
}

export function staffRows(
  measures: StaffMeasure[],
  metas: MeasureMeta[],
  place: StaffPlace,
  // How far the marks by its notes reach over and under it, in spaces.
  marks: Record<Side, number> = { above: 0, below: 0 },
  // The same of the numbers and brackets of its tuplets. The room every staff
  // has is enough for them where no row of text or signs is on their side.
  tuplets: Record<Side, number> = { above: 0, below: 0 },
  // The octave lines that run along it, each as far out as its own notes
  // put it.
  octaveLines: OctaveLineRow[] = [],
  // How many rows the words at its notes take.
  words: Record<Side, number> = { above: 0, below: 0 },
): StaffRows {
  const { isTop, isLower, hasSetup, hasNoteNames, hasFingerings } = place
  let highest = 0
  let lowest = 8
  // How many rows of words each verse has, by its number less one.
  const verseRows: number[] = []
  let hasChordSymbols = false
  // A hairpin runs along the line the dynamics are on.
  let hasDynamics = place.hasHairpin === true
  for (const measure of measures) {
    for (const voice of measure.voices) {
      for (const line of linesOfVoice(measure, voice).flat()) {
        highest = Math.min(highest, line)
        lowest = Math.max(lowest, line)
      }
      for (const event of voice.events) {
        hasChordSymbols ||= event.chordSymbol !== undefined
        hasDynamics ||= event.dynamic !== undefined
        for (const lyric of event.lyrics ?? []) {
          const rows = lyricRows(lyric.text).length
          verseRows[lyric.verse - 1] = Math.max(
            verseRows[lyric.verse - 1] ?? 1,
            rows,
          )
        }
      }
    }
  }
  const verses = verseRows.length
  // The rows over each verse, and over what is under the last.
  const rowsOver = [0]
  for (let verse = 0; verse < verses; verse += 1) {
    rowsOver.push((rowsOver[verse] ?? 0) + (verseRows[verse] ?? 1))
  }
  // Tempo marks and ending brackets are drawn over the top staff only, and
  // over them the signs and words of jumps and of changes of tempo.
  const hasMarks =
    isTop &&
    metas.some(
      (meta) =>
        meta.tempo !== undefined ||
        meta.ending !== undefined ||
        (meta.tempoWords !== undefined && changeWords(meta) === undefined),
    )
  const signsRoom = isTop && metas.some(hasSigns) ? SIGNS_ROOM : 0
  const chordRoom = hasChordSymbols ? 2.2 : 0
  // Words at the notes are the row nearest them on their side: under the
  // chord symbols over a staff, and over the sung words under it.
  const roomOf = (rows: number) =>
    rows > 0 ? WORDS_ROOM + (rows - 1) * WORDS_STEP : 0
  const wordsAbove = roomOf(words.above)
  const wordsBelow = roomOf(words.below)
  // Dynamics stand under a staff, but between the staves of a piano, and
  // over sung notes, clear of the words.
  const areDynamicsAbove = isLower || verses > 0
  // An octave line runs nearest the notes on its side, and every row of that
  // side is beyond the outermost one.
  const lineOn = (side: Side) => {
    const reaches = octaveLines
      .filter(({ line }) => octaveLineSide(line.kind) === side)
      .map(({ reach }) => reach)
    return reaches.length > 0 ? Math.max(...reaches) : undefined
  }
  const lineAbove = lineOn('above')
  const lineBelow = lineOn('below')
  const hasRowsAbove =
    lineAbove !== undefined ||
    hasChordSymbols ||
    wordsAbove > 0 ||
    (hasDynamics && areDynamicsAbove) ||
    hasMarks ||
    signsRoom > 0 ||
    hasSetup
  const hasRowsBelow =
    lineBelow !== undefined ||
    verses > 0 ||
    wordsBelow > 0 ||
    (hasDynamics && !areDynamicsAbove) ||
    place.hasPedal === true ||
    hasNoteNames ||
    hasFingerings
  // The text keeps clear of the notes, of the marks that stand by them, and of
  // their tuplets.
  const notesAbove = Math.max(
    -highest / 2,
    marks.above,
    hasRowsAbove ? tuplets.above : 0,
    lineAbove ?? 0,
  )
  // The stem of a slash goes this much nearer to them than a note's.
  const slashStems = measures.some(hasSlashStem) ? SLASH_STEM / 2 : 0
  const notesBelow = Math.max(
    (lowest - 8) / 2,
    slashStems,
    marks.below,
    hasRowsBelow ? tuplets.below : 0,
    lineBelow ?? 0,
  )
  const dynamicsAbove = hasDynamics && areDynamicsAbove ? 2.5 : 0
  const dynamicsBelow = hasDynamics && !areDynamicsAbove ? 2.5 : 0
  const marksRoom = hasMarks ? 3 : 0
  // Chord symbols and words keep clear of the stems and beams they stand
  // over too.
  const stemsOn = (side: Side) =>
    Math.max(
      0,
      ...measures.map((measure, index) => {
        const meta = metas[index]
        return meta ? stemsPast(measure, meta, side) / 2 : 0
      }),
    )
  const stemsAbove = hasChordSymbols || wordsAbove > 0 ? stemsOn('above') : 0
  const overNotes = Math.max(notesAbove + 1.5, stemsAbove + 0.6) + dynamicsAbove
  const overText = overNotes + wordsAbove
  const lyricsRoom = verses > 0 ? (rowsOver[verses] ?? 0) * VERSE_STEP + 1.2 : 0
  // The pedal's line runs nearest the notes of the staves it is under.
  const pedalRoom = place.hasPedal ? PEDAL_ROOM : 0
  const underNotes = notesBelow + pedalRoom + dynamicsBelow
  // Words under a staff keep clear of the stems they run on under, which they
  // may stand a little nearer to than to a head.
  const overWords =
    wordsBelow > 0 ? Math.max(underNotes, stemsOn('below') - 0.6) : underNotes
  const belowText = overWords + 2.5 + wordsBelow + lyricsRoom
  // The learner's rows start clear of the stems too.
  const hasRows = hasNoteNames || hasFingerings
  const rowsTop = hasRows
    ? Math.max(belowText, ...measures.map((m) => (lowestStem(m) - 8) / 2 + 1))
    : belowText
  const names = hasNoteNames ? Math.max(1, ...measures.map(mostNames)) : 0
  const namesRoom = names > 0 ? names * NAME_STEP + 0.6 : 0
  const fingeringsRoom = hasFingerings ? FINGERING_HEIGHT + 1 : 0
  return {
    above:
      (overNotes +
        1 +
        wordsAbove +
        chordRoom +
        marksRoom +
        signsRoom +
        (hasSetup ? 2 : 0)) *
      SPACE,
    below: (rowsTop + namesRoom + fingeringsRoom) * SPACE,
    verses,
    text: {
      setup: -(overText + chordRoom + marksRoom + signsRoom + 0.5),
      wordsAbove: -overNotes,
      chordSymbols: -overText,
      marks: -(overText + chordRoom + 2.4),
      signs: -(overText + chordRoom + marksRoom + 0.8),
      dynamics: areDynamicsAbove
        ? -(notesAbove + 1.7)
        : 4 + notesBelow + pedalRoom + 2.8,
      pedal: 4 + notesBelow + PEDAL_LINE,
      wordsBelow: 4 + overWords + 2.6,
      lyrics: 4 + overWords + wordsBelow + 2.6,
      rowsOver,
      noteNames: 4 + rowsTop + 0.6,
      fingerings: 4 + rowsTop + namesRoom,
    },
    octaveLines,
  }
}
