// The rows of a staff on one system, in the order they stand out from it.

import { octaveLineSide, type MeasureMeta, type Score } from '@gakufu/core'
import {
  Element,
  type RenderContext,
  type Stave,
  type TextNote,
} from 'vexflow/bravura'
import { setupText } from './guitar.ts'
import {
  NOTE_PADDING,
  type MeasureLayout,
  type StaffLayout,
  type SystemLayout,
} from './layOut.ts'
import { drawFingerings, drawNames } from './learnerRows.ts'
import {
  drawExtenders,
  drawSyllables,
  type LyricLine,
  type Sung,
} from './lyrics.ts'
import { drawnOn, drawOctaveLine, octaveLinesOn } from './octaveLines.ts'
import type { Row } from './rows.ts'
import { drawSigns } from './signs.ts'
import { hasSigns } from './signWords.ts'
import { SPACE } from './space.ts'
import { drawTextOn } from './spacedText.ts'
import { drawHairpins, drawPedals, hasHairpin, hasPedalUnder } from './spans.ts'
import { partOf } from './staff.ts'
import { drawEnding, drawTempo, hasEnding, hasTempo } from './stave.ts'

// How far most rows keep from what is nearer the staff, in spaces.
const GAP = 0.5
// The rows a learner reads are kept apart from the music.
const LEARNER_GAP = 1
// From one row of words to the next, of one verse or of two.
const VERSE_STEP = 1.8

type Place = { score: Score; layout: SystemLayout; staff: StaffLayout }

function textRow(
  notes: TextNote[],
  row: Pick<Row, 'side' | 'least' | 'isAlone'>,
): Row | undefined {
  if (notes.length === 0) return undefined
  return {
    ...row,
    gap: GAP,
    draw: (ctx, line) => {
      for (const note of notes) drawTextOn(ctx, note, line)
    },
  }
}

// Dynamics, with hairpins between them. They stand under a staff, but between
// the staves of a piano, and over sung notes, clear of the words.
function dynamicsRow({ score, layout, staff }: Place): Row | undefined {
  const { slot, index, engraved, sung } = staff
  const { first, count } = layout.line
  const dynamics = engraved
    .flatMap(({ text }) => text.dynamics.flat())
    .filter((note) => note !== undefined)
  const isLed = hasHairpin(score, slot, first, count)
  if (dynamics.length === 0 && !isLed) return undefined
  const isAbove = slot.staff > 0 || sung.length > 0
  return {
    side: isAbove ? 'above' : 'below',
    least: isAbove ? 1.7 : 2.8,
    gap: GAP,
    draw: (ctx, line) => {
      for (const note of dynamics) drawTextOn(ctx, note, line)
      // The middle of a hairpin is level with the middle of the letters.
      const middle = staff.top + (line - 0.5) * SPACE
      if (isLed) drawHairpins(ctx, score, index, layout.geometry, middle)
    },
  }
}

// Octave lines, each as far out as the notes it runs over put it.
function octaveLineRows({ score, layout, staff }: Place): Row[] {
  const { slot, index, top } = staff
  const { first, count } = layout.line
  const lines = octaveLinesOn(score, slot, first, count)
  if (lines.length === 0) return []
  const drawn = drawnOn(score, slot, index, layout.geometry)
  return lines.map((octaveLine) => ({
    side: octaveLineSide(octaveLine.kind),
    // Its number is higher than the gap, which is all that keeps it off a
    // staff with nothing near the line.
    least: 0,
    gap: 0.7,
    draw: (ctx, line) =>
      drawOctaveLine(ctx, octaveLine, drawn, top + line * SPACE),
  }))
}

// The pedal's line under a part's lowest staff.
function pedalRow({ score, layout, staff }: Place): Row | undefined {
  const { slot, top } = staff
  const { first, count } = layout.line
  if (!hasPedalUnder(score, slot, first, count)) return undefined
  return {
    side: 'below',
    least: 3,
    gap: GAP,
    draw: (ctx, line) =>
      drawPedals(ctx, score, slot.part, layout.geometry, top + line * SPACE),
  }
}

// The line of each row of each verse, counted from the first. A verse has as
// many rows as its longest syllable is set in.
function verseLines(sung: Sung[]): LyricLine {
  const rowsOver = [0]
  const last = Math.max(0, ...sung.map(({ verse }) => verse))
  for (let verse = 1; verse <= last; verse += 1) {
    const own = sung.filter((one) => one.verse === verse)
    const rows = Math.max(1, ...own.map((one) => one.rows.length))
    rowsOver.push((rowsOver[verse - 1] ?? 0) + rows)
  }
  return (verse, row) => ((rowsOver[verse - 1] ?? verse - 1) + row) * VERSE_STEP
}

function lyricsRow({ staff }: Place): Row | undefined {
  const { sung, played, held } = staff
  if (sung.length === 0) return undefined
  const lineIn = verseLines(sung)
  return {
    side: 'below',
    least: 2.6,
    gap: GAP,
    isAlone: true,
    draw: (ctx, line) => {
      const lineOf: LyricLine = (verse, row) => line + lineIn(verse, row)
      drawSyllables(ctx, sung, lineOf)
      played.forEach((events, voice) =>
        drawExtenders(ctx, events, held[voice] ?? [], lineOf),
      )
    },
  }
}

function namesRow({ score, staff }: Place): Row | undefined {
  const { slot, top, under } = staff
  if (slot.staff > 0 || !partOf(score, slot).showNoteNames) return undefined
  return {
    side: 'below',
    least: 3.1,
    gap: LEARNER_GAP,
    isAlone: true,
    draw: (ctx, line) => drawNames(ctx, under, top + line * SPACE),
  }
}

function fingeringsRow({ score, staff }: Place): Row | undefined {
  const { slot, top, under } = staff
  if (slot.staff > 0 || !partOf(score, slot).showFingerings) return undefined
  return {
    side: 'below',
    least: 2.5,
    gap: LEARNER_GAP,
    isAlone: true,
    draw: (ctx, line) => drawFingerings(ctx, under, top + line * SPACE),
  }
}

// A row over the top staff of what stands over whole measures, drawn in each
// measure on its own.
function measuresRow(
  { layout, staff }: Place,
  row: Pick<Row, 'least' | 'isAlone'>,
  isIn: (meta: MeasureMeta) => boolean,
  drawIn: (
    ctx: RenderContext,
    stave: Stave,
    measure: MeasureLayout,
    line: number,
  ) => void,
): Row | undefined {
  const { measures } = layout
  if (staff.index > 0 || !measures.some(({ meta }) => isIn(meta))) {
    return undefined
  }
  return {
    ...row,
    side: 'above',
    gap: GAP,
    draw: (ctx, line) => {
      measures.forEach((measure, index) => {
        const stave = staff.staves[index]
        if (stave) drawIn(ctx, stave, measure, line)
      })
    },
  }
}

// A guitar's tuning and capo, over the left end of its first system.
function setupRow({ score, layout, staff }: Place): Row | undefined {
  const [start] = layout.measures
  const setup = setupText(partOf(score, staff.slot))
  if (start?.index !== 0 || setup === '') return undefined
  const text = new Element('TextNote.text')
  text.setText(setup)
  return {
    side: 'above',
    least: 2,
    gap: GAP,
    draw: (ctx, line) => {
      text.renderText(ctx, start.left, staff.top + line * SPACE)
    },
  }
}

// The rows of one staff of a system, those of a side in order from the staff
// outward: how loud the notes are and where they sound belong to the notes, so
// they are nearest, then what is said of a passage, and farthest what is read
// along the whole line. It is the order LilyPond and MuseScore engrave in.
export function rowsOf(
  score: Score,
  layout: SystemLayout,
  staff: StaffLayout,
): Row[] {
  const place = { score, layout, staff }
  const text = staff.engraved.map((engraved) => engraved.text)
  const wordsAbove = text.flatMap((own) => own.wordsAbove)
  const wordsBelow = text.flatMap((own) => own.wordsBelow)
  const chordNames = text
    .flatMap((own) => own.chordNames.flat())
    .filter((note) => note !== undefined)
  return [
    dynamicsRow(place),
    ...octaveLineRows(place),
    textRow(wordsAbove, { side: 'above', least: 1.5 }),
    textRow(wordsBelow, { side: 'below', least: 2.6 }),
    pedalRow(place),
    textRow(chordNames, { side: 'above', least: 1.5, isAlone: true }),
    lyricsRow(place),
    namesRow(place),
    fingeringsRow(place),
    measuresRow(place, { least: 3.9 }, hasEnding, (ctx, stave, at, line) =>
      drawEnding(ctx, stave, score, at.index, line),
    ),
    measuresRow(place, { least: 2.3 }, hasTempo, (ctx, stave, at, line) =>
      drawTempo(ctx, stave, at.meta, line),
    ),
    measuresRow(
      place,
      { least: 2.3, isAlone: true },
      hasSigns,
      (ctx, stave, at, line) =>
        drawSigns(ctx, stave, at.meta, line, at.noteStart + NOTE_PADDING),
    ),
    setupRow(place),
  ].filter((row) => row !== undefined)
}
