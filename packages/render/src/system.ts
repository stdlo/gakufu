// One system: a line of measures across every staff of the score, laid
// out, drawn, and measured so clicks and cursors can be placed on it.

import type { Event, Part, Score, StaffMeasure } from '@gakufu/core'
import {
  Barline,
  Formatter,
  Stave,
  TabStave,
  type RenderContext,
  type Voice,
} from 'vexflow/bravura'
import type { Line } from './breakLines.ts'
import { drawCurves, drawHyphens, type Played, type Sung } from './curves.ts'
import { engraveStaff, type EngravedStaff } from './engrave.ts'
import {
  eventGeometry,
  spreadGeometry,
  type SystemGeometry,
} from './geometry.ts'
import { SPACE, staffRows, type StaffRows } from './rows.ts'
import {
  connect,
  dressStave,
  flagFullness,
  placeTempo,
  type PartStaves,
} from './stave.ts'

const STAFF_HEIGHT = 4 * SPACE
const TAB_GAP = 3 * SPACE
const TAB_LINE_GAP = 13
// VexFlow leaves four staff spaces above a stave's top line.
const STAVE_HEADROOM = 4 * SPACE
const SYSTEM_GAP = 2.5 * SPACE
// Room on the left of every system for a brace.
export const SYSTEM_INDENT = 26
const NOTE_PADDING = 12

// One staff of the score, counted through all its parts.
export type StaffSlot = { part: number; staff: number }

export function staffSlots(score: Score): StaffSlot[] {
  return score.parts.flatMap((part, partIndex) =>
    part.staves.map((_, staff) => ({ part: partIndex, staff })),
  )
}

// What is drawn on a system besides the music: its first measure's number,
// if it shows one, and the small 8 on an octave clef.
export type SystemMarks = { number: number | undefined; octaveMarks: boolean }

export type SystemPlan = {
  // The measures on the system, and the width each is drawn at.
  line: Line
  first: number
  widths: number[]
  rows: StaffRows[]
  // The y of each staff's top line, and of its tablature's top line.
  tops: number[]
  tabTops: (number | undefined)[]
  height: number
}

function measuresOf(score: Score, slot: StaffSlot): StaffMeasure[] {
  return score.parts[slot.part]?.staves[slot.staff]?.measures ?? []
}

function partOf(score: Score, slot: StaffSlot): Part {
  const part = score.parts[slot.part]
  if (!part) throw new RangeError(`No part ${slot.part}`)
  return part
}

// Where each staff of a system goes and how tall the system is, from the
// notes alone.
export function planSystem(
  score: Score,
  first: number,
  widths: number[],
): SystemPlan {
  const metas = score.measures.slice(first, first + widths.length)
  const slots = staffSlots(score)
  const rows = slots.map((slot, index) =>
    staffRows(
      measuresOf(score, slot).slice(first, first + widths.length),
      metas,
      index === 0,
    ),
  )
  const tops: number[] = []
  const tabTops: (number | undefined)[] = []
  let y = 0
  slots.forEach((slot, index) => {
    const row = rows[index]
    if (!row) return
    y += row.above
    tops.push(y)
    y += STAFF_HEIGHT + row.below
    const part = partOf(score, slot)
    if (part.showTab) {
      tabTops.push(y + TAB_GAP)
      const strings = part.tuning?.length ?? 6
      y += TAB_GAP + (strings - 1) * TAB_LINE_GAP + 2 * SPACE
    } else {
      tabTops.push(undefined)
    }
  })
  return {
    line: { first, count: widths.length },
    first,
    widths,
    rows,
    tops,
    tabTops,
    height: y + SYSTEM_GAP,
  }
}

type Drawn = {
  engraved: EngravedStaff
  stave: Stave
  measure: StaffMeasure
}

function lastEvent(
  score: Score,
  slot: StaffSlot,
  measure: number,
  voice: number,
): Event | undefined {
  return measuresOf(score, slot)[measure]?.voices[voice]?.events.at(-1)
}

// The widths a measure's notes need at least, and how much its clef and
// signatures add in front of them.
export function measureWidth(score: Score, index: number): number {
  const meta = score.measures[index]
  if (!meta) return 0
  const rows = staffRows([], [], false)
  const voices: Voice[] = []
  const formatter = new Formatter()
  let modifiers = 0
  for (const slot of staffSlots(score)) {
    const measures = measuresOf(score, slot)
    const measure = measures[index]
    if (!measure) continue
    const engraved = engraveStaff(measure, meta, partOf(score, slot), rows.text)
    const group = [...engraved.noteVoices, ...engraved.textVoices]
    formatter.joinVoices(group)
    voices.push(...group)
    for (const tab of engraved.tabVoices) {
      formatter.joinVoices([tab])
      voices.push(tab)
    }
    const stave = new Stave(0, 0, 400)
    dressStave(
      stave,
      score,
      index,
      { now: measure.clef, before: measures[index - 1]?.clef ?? measure.clef },
      false,
      undefined,
      undefined,
      true,
    )
    modifiers = Math.max(modifiers, stave.getNoteStartX())
  }
  const notes = formatter.preCalculateMinTotalWidth(voices)
  return Math.max(60, notes * 1.15 + modifiers + 2 * NOTE_PADDING)
}

export function drawSystem(
  ctx: RenderContext,
  score: Score,
  plan: SystemPlan,
  marks: SystemMarks,
): SystemGeometry {
  const slots = staffSlots(score)
  const geometry: SystemGeometry = { height: plan.height, measures: [] }
  // For each staff and voice, the events drawn so far with their notes.
  const played: Played[][][] = slots.map(() => [[], []])
  // For each staff, its syllables across the system.
  const sung: Sung[][] = slots.map(() => [])
  let x = SYSTEM_INDENT
  plan.widths.forEach((width, offset) => {
    const index = plan.first + offset
    const meta = score.measures[index]
    if (!meta) return
    const staves: Stave[] = []
    const parts: PartStaves[] = []
    const drawn: Drawn[] = []
    const formatter = new Formatter()
    const voices: Voice[] = []
    slots.forEach((slot, k) => {
      const measures = measuresOf(score, slot)
      const measure = measures[index]
      const row = plan.rows[k]
      const top = plan.tops[k]
      if (!measure || !row || top === undefined) return
      const stave = new Stave(x, top - STAVE_HEADROOM, width)
      dressStave(
        stave,
        score,
        index,
        { now: measure.clef, before: measures[index - 1]?.clef },
        offset === 0,
        k === 0 ? row.text.marks : undefined,
        k === 0 && offset === 0 ? marks.number : undefined,
        marks.octaveMarks,
      )
      const part = partOf(score, slot)
      const engraved = engraveStaff(measure, meta, part, row.text)
      const group = [...engraved.noteVoices, ...engraved.textVoices]
      for (const voice of group) voice.setStave(stave)
      formatter.joinVoices(group)
      voices.push(...group)
      staves.push(stave)
      drawn.push({ engraved, stave, measure })
      if (slot.staff === 0) parts.push({ part, staves: [] })
      parts.at(-1)?.staves.push(stave)
      const tabTop = plan.tabTops[k]
      if (tabTop !== undefined) {
        const tab = new TabStave(x, tabTop - STAVE_HEADROOM, width, {
          numLines: part.tuning?.length ?? 6,
        })
        if (offset === 0) tab.addClef('tab')
        if (!score.measures[index + 1]) tab.setEndBarType(Barline.type.END)
        for (const voice of engraved.tabVoices) {
          voice.setStave(tab)
          formatter.joinVoices([voice])
          voices.push(voice)
        }
        staves.push(tab)
        parts.at(-1)?.staves.push(tab)
      }
    })
    const noteStart = Math.max(...staves.map((stave) => stave.getNoteStartX()))
    for (const stave of staves) stave.setNoteStartX(noteStart)
    const noteEnd = Math.min(...staves.map((stave) => stave.getNoteEndX()))
    formatter.format(voices, noteEnd - noteStart - 2 * NOTE_PADDING)
    for (const stave of staves) {
      placeTempo(stave)
      stave.setContext(ctx).draw()
    }
    for (const voice of voices) voice.draw(ctx)
    for (const { engraved } of drawn) {
      for (const beam of engraved.beams) beam.setContext(ctx).draw()
      for (const tuplet of engraved.tuplets) tuplet.setContext(ctx).draw()
    }
    connect(ctx, parts, meta, offset === 0, !score.measures[index + 1])
    drawn.forEach(({ stave }, k) => {
      const slot = slots[k]
      if (slot) flagFullness(ctx, stave, score, { ...slot, measure: index })
    })

    geometry.measures.push({
      measure: index,
      left: x,
      right: x + width,
      noteStart,
      noteEnd,
      staves: drawn.map(({ engraved, stave, measure }) => ({
        top: stave.getYForLine(0),
        spacing: stave.getSpacingBetweenLines(),
        voices: engraved.isMeasureRest
          ? spreadGeometry(measure, meta, stave)
          : engraved.notes.map((notes) => notes.map(eventGeometry)),
      })),
    })
    drawn.forEach(({ engraved, stave, measure }, k) => {
      for (const syllable of engraved.syllables) {
        sung[k]?.push({ ...syllable, stave })
      }
      measure.voices.forEach((voice, v) => {
        voice.events.forEach((event, e) => {
          played[k]?.[v]?.push({ event, note: engraved.notes[v]?.[e] })
        })
      })
    })
    x += width
  })
  for (const line of sung) drawHyphens(ctx, line)
  slots.forEach((slot, k) => {
    played[k]?.forEach((events, voice) => {
      drawCurves(ctx, events, lastEvent(score, slot, plan.first - 1, voice))
    })
  })
  return geometry
}
