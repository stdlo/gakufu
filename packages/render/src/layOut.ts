// The measures of one system laid out: every staff's notes, text, and marks
// as VexFlow objects in their places across the page, ready to be drawn.

import {
  handOf,
  MAX_VOICES,
  neckOf,
  voicesIn,
  type HeldSyllable,
  type MeasureMeta,
  type Neck,
  type Score,
} from '@gakufu/core'
import { Barline, TabStave, Stave, type RenderContext } from 'vexflow/bravura'
import type { Line } from './breakLines.ts'
import { drawBreaks } from './breaks.ts'
import { movedDown, type Box } from './clearance.ts'
import { drawLegatoSlurs, drawSlurs, tiesOn, type StaffTie } from './curves.ts'
import type { EngravedStaff } from './engrave.ts'
import { engraveMeasure, type EngravedMeasure } from './engraveMeasure.ts'
import {
  drawGlissandos,
  drawSlides,
  drawTremolo,
  type Edges,
} from './figures.ts'
import {
  eventGeometry,
  headMiddle,
  movedGeometry,
  spreadGeometry,
  type MeasureGeometry,
  type StaffGeometry,
} from './geometry.ts'
import { inkOf } from './ink.ts'
import type { PlacedUnder } from './learnerRows.ts'
import type { Sung, SungOver } from './lyrics.ts'
import type { Marked } from './marks.ts'
import type { Page } from './noteWords.ts'
import { onsetsOf, putOnsets, type Onset, type Spacing } from './onsets.ts'
import { SPACE } from './space.ts'
import {
  measuresOf,
  partOf,
  soundingOf,
  staffSlots,
  tabTuning,
  type StaffSlot,
} from './staff.ts'
import { dressedStave, type MeasureStave, type PartStaves } from './stave.ts'
import { layOutTab, type Beside, type TabLayout } from './tablature.ts'

// VexFlow leaves four staff spaces above a stave's top line.
export const STAVE_HEADROOM = 4 * SPACE
// Room on the left of every system for a brace.
export const SYSTEM_INDENT = 26
export const NOTE_PADDING = 12
// Between two lines of tablature, as VexFlow draws them.
const TAB_LINE_GAP = 13
// The room VexFlow leaves over the top line of tablature: four of its own
// gaps, which are wider than a staff's.
export const TAB_HEADROOM = 4 * TAB_LINE_GAP
// From the left edge of a notehead to its middle.
const HALF_HEAD = 6

// What is drawn on a system besides the music: its first measure's number,
// if it shows one, and the small 8 on an octave clef.
export type SystemMarks = { number: number | undefined; octaveMarks: boolean }

// Where a staff of a system goes: the y of its top line, and its tablature,
// if it has one: the y of the top line and how many strings it has.
type TabPlace = { top: number; strings: number }
export type StaffPlace = { top: number; tab: TabPlace | undefined }

// The measures of a system, how wide each is drawn, how far the page goes on
// from the system's left end, and for each staff and voice the held syllables
// whose lines are on the system. A measure with `onsets` has its notes at those
// places, and any other has them spaced for its width.
export type SystemMeasures = {
  line: Line
  widths: number[]
  onsets?: (Onset[] | undefined)[]
  room: number
  held: HeldSyllable[][][]
}

export type MeasureLayout = {
  index: number
  meta: MeasureMeta
  // The staves of each part of the score, for the lines that join them.
  parts: PartStaves[]
  // Where it starts and ends, and where its notes do, inside the clef and the
  // barlines.
  left: number
  right: number
  noteStart: number
  noteEnd: number
  spacing: Spacing
}

// One staff across the system. The lists of the same length as the system's
// measures have something for each of them.
export type StaffLayout = {
  slot: StaffSlot
  // Which staff of the system it is, from the top.
  index: number
  top: number
  staves: MeasureStave[]
  engraved: EngravedStaff[]
  // Of each voice, its events in the order they are played.
  played: SungOver[][]
  sung: Sung[]
  held: HeldSyllable[][]
  // What stands under its notes.
  under: PlacedUnder[]
  // Its notes and rests, for their marks.
  marked: Marked[]
  // The ties between two of its own notes.
  ties: StaffTie[]
  // Of each voice, the events beside the system.
  beside: Beside[]
  // The neck its part is played on, where the part is a guitar's.
  neck: Neck | undefined
  tab: TabLayout | undefined
  // Where the notes of the system start and end.
  edges: Edges
  // The ink of its notes, with their beams, slurs, and ties.
  noteInk: Box[]
}

// One measure on one staff, with the ink of its notes when the staff's top line
// is at 0.
type StaffMeasureLayout = {
  stave: MeasureStave
  tabStave: TabStave | undefined
  engraved: EngravedStaff
  ink: Box[]
}

// One measure of a system laid out. Nothing in it goes by the system's other
// measures, so one that stands where it stood is laid out again with them and
// not anew.
export type LaidOutMeasure = {
  measure: MeasureLayout
  // From the top staff down.
  staves: StaffMeasureLayout[]
  // Where its notes are when every staff is at the top of the page.
  geometry: MeasureGeometry
}

export type SystemLayout = {
  line: Line
  page: Page
  measures: LaidOutMeasure[]
  staves: StaffLayout[]
  // The ties from one staff of a part to another.
  tiesAcross: StaffTie[]
  geometry: MeasureGeometry[]
}

// Puts notes and text where their staves are now.
function putOnStaves(
  { noteVoices, textVoices, roomlessVoices, tabVoices }: EngravedStaff,
  stave: Stave,
  tabStave: TabStave | undefined,
): void {
  for (const voice of [...noteVoices, ...textVoices, ...roomlessVoices]) {
    for (const note of voice.getTickables()) note.setStave(stave)
  }
  if (!tabStave) return
  for (const voice of tabVoices) {
    // A voice puts its notes on its own stave as it is drawn.
    voice.setStave(tabStave)
    for (const note of voice.getTickables()) note.setStave(tabStave)
  }
}

// Puts the staves of a measure where they go down the page, or at its top where
// no place is given.
function putMeasure({ staves }: LaidOutMeasure, places: StaffPlace[]): void {
  staves.forEach(({ stave, tabStave, engraved }, k) => {
    const { top = 0, tab } = places[k] ?? {}
    stave.setY(top - STAVE_HEADROOM)
    tabStave?.setY((tab?.top ?? 0) - TAB_HEADROOM)
    putOnStaves(engraved, stave, tabStave)
  })
}

// Puts a measure that was drawn back as it was when it was laid out. What its
// tuplets were moved out of the way of may be gone.
function putBack(measure: LaidOutMeasure): void {
  putMeasure(measure, [])
  for (const { engraved } of measure.staves) {
    for (const tuplet of engraved.tuplets) tuplet.moveBack()
  }
}

// Lays out the measure that is `offset` measures into a system, and its notes
// on each staff.
function layOutMeasure(
  score: Score,
  written: Score,
  { line, widths, onsets }: SystemMeasures,
  offset: number,
  x: number,
  marks: SystemMarks,
  engravedMeasure: EngravedMeasure | undefined,
): LaidOutMeasure | undefined {
  const index = line.first + offset
  const meta = score.measures[index]
  const width = widths[offset]
  if (!meta || width === undefined) return undefined
  const isStart = offset === 0
  const { formatter, voices, roomlessVoices, ...music } =
    engravedMeasure ?? engraveMeasure(score, index, marks.octaveMarks)
  const parts: PartStaves[] = []
  const slots = staffSlots(score)
  const dressed = slots.flatMap((slot, k) => {
    const engraved = music.staves[k]
    if (!engraved) return []
    const at = { x, y: -STAVE_HEADROOM, width }
    const stave = dressedStave(score, slot, index, at, {
      isSystemStart: isStart,
      measureNumber: k === 0 && isStart ? marks.number : undefined,
      hasOctaveMarks: marks.octaveMarks,
    })
    const part = partOf(score, slot)
    if (slot.staff === 0) {
      parts.push({ instrument: part.instrument, staves: [] })
    }
    parts.at(-1)?.staves.push(stave)
    const tuning = tabTuning(score, slot)
    let tabStave: TabStave | undefined
    if (tuning) {
      tabStave = new TabStave(x, -TAB_HEADROOM, width, {
        numLines: tuning.length,
        leftBar: !isStart,
      })
      if (isStart) tabStave.addClef('tab')
      if (!score.measures[index + 1]) tabStave.setEndBarType(Barline.type.END)
      parts.at(-1)?.staves.push(tabStave)
    }
    return { stave, tabStave, engraved }
  })
  const allStaves = parts.flatMap((part) => part.staves)
  // Clefs, signatures, and first notes stand under one another.
  Stave.formatBegModifiers(allStaves)
  const noteStart = allStaves[0]?.getNoteStartX() ?? x
  const noteEnd = Math.min(...allStaves.map((stave) => stave.getNoteEndX()))
  const all = [...voices, ...roomlessVoices]
  const room = noteEnd - noteStart - 2 * NOTE_PADDING
  formatter.format(all, room)
  const held = onsets?.[offset]
  if (held) putOnsets(formatter, held)
  const start = noteStart + NOTE_PADDING - x
  const spacing = { start, room, onsets: onsetsOf(formatter) }
  const staves = dressed.map(({ stave, tabStave, engraved }) => {
    // VexFlow centres a fret on the left edge of the note over it.
    tabStave?.setNoteStartX(noteStart + HALF_HEAD)
    putOnStaves(engraved, stave, tabStave)
    const ink = inkOf((ctx) => drawNotes(ctx, engraved))
    return { stave, tabStave, engraved, ink }
  })
  const span = { left: x, right: x + width, noteStart, noteEnd }
  const measure = { index, meta, parts, spacing, ...span }
  // VexFlow settles how far a stem reaches when it first draws the note's beam,
  // so where the notes are is read once their ink has been.
  const geometry = {
    measure: index,
    ...span,
    staves: slots.flatMap((slot, k) => {
      const one = staves[k]
      return one ? [staffGeometry(written, slot, measure, one)] : []
    }),
  }
  return { measure, staves, geometry }
}

// The notes and rests of a staff in one measure, with what their marks and
// what is drawn along them go by.
function eventsOf(
  score: Score,
  slot: StaffSlot,
  index: number,
  { stave, engraved }: StaffMeasureLayout,
): { played: SungOver[][]; marked: Marked[] } {
  const measure = measuresOf(score, slot)[index]
  const part = partOf(score, slot)
  const hand = handOf(part, slot.staff)
  if (!measure) return { played: [], marked: [] }
  const voices = voicesIn(measure)
  const played = measure.voices.map(({ events }, voice) =>
    events.map((event, at) => ({
      event,
      note: engraved.notes[voice]?.[at],
      stave,
      syllables: engraved.syllables[voice]?.[at] ?? [],
      measure: index,
      index: at,
    })),
  )
  const marked = played.flatMap((events, voice) => {
    // A measure drawn as one rest shows the fermata of its rests there, once.
    const held = events.findIndex(({ event }) => event.fermata)
    return events.flatMap(({ event, note }, at) => {
      const shown = note ?? (at === held ? engraved.measureRest : undefined)
      if (!shown) return []
      const place = { instrument: part.instrument, hand, voice, voices }
      return [
        { ...place, event, measure: index, index: at, note: shown, stave },
      ]
    })
  })
  return { played, marked }
}

// Draws the notes of a staff in one measure, with their beams and tremolos.
export function drawNotes(
  ctx: RenderContext,
  { noteVoices, beams, tremolos, struck }: EngravedStaff,
): void {
  for (const voice of noteVoices) voice.draw(ctx)
  for (const beam of beams) beam.setContext(ctx).draw()
  for (const tremolo of tremolos) tremolo.setContext(ctx).draw()
  for (const one of struck) drawTremolo(ctx, one)
}

// Draws what leads from one note of a staff to another, across its measures:
// slurs, ties, glissandos, and slides, and the breath marks between them.
export function drawBetweenNotes(
  ctx: RenderContext,
  staff: Omit<StaffLayout, 'noteInk'>,
): void {
  const { neck, edges } = staff
  staff.played.forEach((events, voice) => {
    const { before, after } = staff.beside[voice] ?? {}
    drawSlurs(ctx, events)
    const leadsIn = before?.notes.some(({ legato }) => legato) ?? false
    drawLegatoSlurs(ctx, events, leadsIn)
    drawGlissandos(ctx, events, edges, before?.glissando)
    if (neck) drawSlides(ctx, events, { before, after }, neck, edges)
  })
  for (const { tie } of staff.ties) tie.setContext(ctx).draw()
  drawBreaks(ctx, staff.marked)
}

// The events beside a system of `count` measures from `first` on in each
// voice of a staff. Only a voice that starts or ends with the system goes on
// past it there.
function besideOf(
  score: Score,
  slot: StaffSlot,
  { first, count }: Line,
  played: SungOver[][],
): Beside[] {
  const sounding = soundingOf(score, slot)
  return played.map((events, voice) => {
    const eventsIn = (measure: number) =>
      sounding[measure]?.voices[voice]?.events ?? []
    const end = first + count
    const isAtStart = events[0]?.measure === first
    const isAtEnd = events.at(-1)?.measure === end - 1
    return {
      before: isAtStart ? eventsIn(first - 1).at(-1) : undefined,
      after: isAtEnd ? eventsIn(end)[0] : undefined,
    }
  })
}

// Where the events of a staff are in one measure. Those of a measure of rests
// are read from the score as it is written, and not as it is fitted to its
// line.
function staffGeometry(
  written: Score,
  slot: StaffSlot,
  { index, meta }: MeasureLayout,
  { stave, engraved }: StaffMeasureLayout,
): StaffGeometry {
  const measure = measuresOf(written, slot)[index]
  const voices =
    engraved.isMeasureRest && measure
      ? spreadGeometry(measure, meta, stave)
      : engraved.notes.map((notes) => notes.map(eventGeometry))
  return {
    top: stave.getYForLine(0),
    spacing: stave.getSpacingBetweenLines(),
    bottom: stave.getYForLine(4),
    voices: voices.map((events, voice) =>
      events.map((event, at) => {
        const letters = engraved.text.dynamics[voice]?.[at]
        if (!letters) return event
        const { x, w } = letters.getTextInk(letters.getAbsoluteX(), 0)
        return { ...event, letters: { left: x, right: x + w } }
      }),
    ),
    texts: [],
  }
}

// Lays out a system of the score as it is fitted to its line, given the score
// as it is written too. Every staff and its tablature are at the top of the
// page, for the ink of each says what room it takes. `engraved` has those of its
// measures that are engraved already and laid out nowhere yet, and `kept` those
// that are laid out already as they would be here.
export function layOutSystem(
  score: Score,
  written: Score,
  place: SystemMeasures,
  marks: SystemMarks,
  engraved: (EngravedMeasure | undefined)[] = [],
  kept: (LaidOutMeasure | undefined)[] = [],
): SystemLayout {
  const { line, widths, room } = place
  let x = SYSTEM_INDENT
  const laidOut = widths.flatMap((width, offset) => {
    const left = x
    x += width
    const before = kept[offset]
    if (before) {
      putBack(before)
      return before
    }
    return (
      layOutMeasure(
        score,
        written,
        place,
        offset,
        left,
        marks,
        engraved[offset],
      ) ?? []
    )
  })
  const slots = staffSlots(score)
  const ties = score.parts.map((part, index) =>
    tiesOn(
      part,
      line.first,
      laidOut.map(({ staves }) =>
        staves
          .filter((_, k) => slots[k]?.part === index)
          .map(({ engraved }) => engraved.notes),
      ),
    ),
  )
  const edges = {
    left: laidOut[0]?.measure.noteStart ?? 0,
    right: laidOut.at(-1)?.measure.noteEnd ?? 0,
  }
  const staves = slots.map((slot, k) => {
    const own = laidOut.flatMap(({ staves }) => staves[k] ?? [])
    const events = own.map((one, offset) =>
      eventsOf(score, slot, line.first + offset, one),
    )
    const played = Array.from({ length: MAX_VOICES }, (_, voice) =>
      events.flatMap((measure) => measure.played[voice] ?? []),
    )
    const staff = {
      slot,
      index: k,
      top: 0,
      staves: own.map(({ stave }) => stave),
      engraved: own.map(({ engraved }) => engraved),
      played,
      beside: besideOf(score, slot, line, played),
      neck: neckOf(partOf(score, slot)),
      tab: layOutTab(score, slot, line.first, own),
      sung: own.flatMap(({ stave, engraved }) =>
        engraved.syllables.flat(2).map((one) => ({ ...one, stave })),
      ),
      held: place.held[k] ?? [],
      under: own.flatMap(({ engraved }) =>
        engraved.under.flatMap((under) => {
          const note = engraved.notes[under.voice]?.[under.event]
          return note ? [{ under, x: headMiddle(note) }] : []
        }),
      ),
      marked: events.flatMap(({ marked }) => marked),
      ties: (ties[slot.part] ?? []).filter(
        ({ from, to }) => from === slot.staff && to === slot.staff,
      ),
      edges,
    }
    const noteInk = [
      ...own.flatMap(({ ink }) => ink),
      ...inkOf((ctx) => drawBetweenNotes(ctx, staff)),
    ]
    return { ...staff, noteInk }
  })
  return {
    line,
    page: { left: SYSTEM_INDENT, right: SYSTEM_INDENT + room },
    measures: laidOut,
    staves,
    tiesAcross: ties.flat().filter(({ from, to }) => from !== to),
    geometry: laidOut.map(({ geometry }) => geometry),
  }
}

// The y of the last line of tablature.
export function lastTabLine({ top, strings }: TabPlace): number {
  return top + (strings - 1) * TAB_LINE_GAP
}

// Puts the staves of a system where they go down the page.
export function putStaves(
  layout: SystemLayout,
  places: StaffPlace[],
): SystemLayout {
  for (const measure of layout.measures) putMeasure(measure, places)
  const staves = layout.staves.map((staff, k): StaffLayout => {
    const { top = 0 } = places[k] ?? {}
    const noteInk = staff.noteInk.map((box) => movedDown(box, top - staff.top))
    return { ...staff, top, noteInk }
  })
  const geometry = layout.geometry.map((measure) => ({
    ...measure,
    staves: measure.staves.map((staff, k) => {
      const by = (staves[k]?.top ?? 0) - (layout.staves[k]?.top ?? 0)
      const tab = places[k]?.tab
      const moved = movedGeometry(staff, by)
      return tab ? { ...moved, bottom: lastTabLine(tab) } : moved
    }),
  }))
  return { ...layout, staves, geometry }
}
