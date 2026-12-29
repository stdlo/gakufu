// How much room a staff needs above and below its five lines on one
// system, and the lines its text sits on, worked out from the notes
// alone so a system's height is known before it is drawn.

import {
  clefsOfEvents,
  durationTicks,
  staffLine,
  TICKS_PER_QUARTER,
  type MeasureMeta,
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
// How far a stem reaches from its note's head, in half spaces.
const STEM = 7

export type StaffRows = {
  // Drawing units from the top line up, and from the bottom line down.
  above: number
  below: number
  // How many verses are sung to it.
  verses: number
  text: TextRows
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

// How far below the staff's top line the notes of each event of a voice are
// drawn, in half spaces, each under the clef in force where its event starts.
function linesOfVoice(measure: StaffMeasure, voice: Voice): number[][] {
  const clefs = clefsOfEvents(measure, voice)
  return voice.events.map(({ notes }, event) =>
    notes.map((note) => staffLine(clefs[event] ?? measure.clef, note)),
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

// How far the stems of a measure's first voice reach over the staff, in half
// spaces out from its top line. The notes under one beam all have their stems
// the way most of them lie from the middle line, and end at the beam, over
// the highest of them.
function stemsReach(measure: StaffMeasure, time: TimeSignature): number {
  const [voice] = measure.voices
  if (!voice) return 0
  const lines = linesOfVoice(measure, voice)
  const beamed = beamRuns(voice, time)
  const alone = voice.events.flatMap(({ duration }, event) => {
    const isBeamed = beamed.some(({ from, to }) => event >= from && event < to)
    return duration.base === 'whole' || isBeamed
      ? []
      : [{ from: event, to: event + 1 }]
  })
  const tops = [...beamed, ...alone]
    .map(({ from, to }) => lines.slice(from, to).flat())
    .filter(
      (lines) =>
        lines.length > 0 && (beamGoesUp(lines) || voicesIn(measure) > 1),
    )
    .map((lines) => STEM - Math.min(...lines))
  return Math.max(0, ...tops)
}

// Every system is planned at each change to the score, and nearly all of its
// measures are the same objects as before, so theirs is not worked out again.
const reaches = new WeakMap<
  StaffMeasure,
  { time: TimeSignature; reach: number }
>()

function stemsOver(measure: StaffMeasure, { time }: MeasureMeta): number {
  const kept = reaches.get(measure)
  if (kept?.time === time) return kept.reach
  const reach = stemsReach(measure, time)
  reaches.set(measure, { time, reach })
  return reach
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
  // Dynamics stand under a staff, but between the staves of a piano, and
  // over sung notes, clear of the words.
  const areDynamicsAbove = isLower || verses > 0
  const hasRowsAbove =
    hasChordSymbols ||
    (hasDynamics && areDynamicsAbove) ||
    hasMarks ||
    signsRoom > 0 ||
    hasSetup
  const hasRowsBelow =
    verses > 0 ||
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
  )
  const notesBelow = Math.max(
    (lowest - 8) / 2,
    marks.below,
    hasRowsBelow ? tuplets.below : 0,
  )
  const dynamicsAbove = hasDynamics && areDynamicsAbove ? 2.5 : 0
  const dynamicsBelow = hasDynamics && !areDynamicsAbove ? 2.5 : 0
  const marksRoom = hasMarks ? 3 : 0
  // Chord symbols keep clear of the stems and beams they stand over too.
  const stemsAbove = hasChordSymbols
    ? Math.max(
        0,
        ...measures.map((measure, index) => {
          const meta = metas[index]
          return meta ? stemsOver(measure, meta) / 2 : 0
        }),
      )
    : 0
  const overNotes = Math.max(notesAbove + 1.5, stemsAbove + 0.6) + dynamicsAbove
  const lyricsRoom = verses > 0 ? (rowsOver[verses] ?? 0) * VERSE_STEP + 1.2 : 0
  // The pedal's line runs nearest the notes of the staves it is under.
  const pedalRoom = place.hasPedal ? PEDAL_ROOM : 0
  const belowText = notesBelow + 2.5 + pedalRoom + dynamicsBelow + lyricsRoom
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
      (overNotes + 1 + chordRoom + marksRoom + signsRoom + (hasSetup ? 2 : 0)) *
      SPACE,
    below: (rowsTop + namesRoom + fingeringsRoom) * SPACE,
    verses,
    text: {
      setup: -(overNotes + chordRoom + marksRoom + signsRoom + 0.5),
      chordSymbols: -overNotes,
      marks: -(overNotes + chordRoom + 2.4),
      signs: -(overNotes + chordRoom + marksRoom + 0.8),
      dynamics: areDynamicsAbove
        ? -(notesAbove + 1.7)
        : 4 + notesBelow + pedalRoom + 2.8,
      pedal: 4 + notesBelow + PEDAL_LINE,
      lyrics: 4 + notesBelow + pedalRoom + dynamicsBelow + 2.6,
      rowsOver,
      noteNames: 4 + rowsTop + 0.6,
      fingerings: 4 + rowsTop + namesRoom,
    },
  }
}
