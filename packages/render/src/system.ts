// One system: a line of measures across every staff of the score, laid
// out, drawn, and measured so clicks and cursors can be placed on it.

import {
  handOf,
  heldSyllables,
  MAX_VOICES,
  measureMetaAt,
  neckOf,
  voicesIn,
  type HeldSyllable,
  type Score,
  type StaffMeasure,
} from '@gakufu/core'
import {
  Barline,
  Element,
  Formatter,
  Stave,
  TabStave,
  type RenderContext,
  type StaveNote,
  type Voice,
} from 'vexflow/bravura'
import type { Line } from './breakLines.ts'
import { bendsRoom } from './bends.ts'
import { drawBreaks } from './breaks.ts'
import { drawLegatoSlurs, drawSlurs, drawTies } from './curves.ts'
import { drawGlissandos, drawSlides, drawTremolo } from './figures.ts'
import { engraveStaff, lyricLine, type EngravedStaff } from './engrave.ts'
import {
  eventGeometry,
  spreadGeometry,
  textGeometry,
  type StaffGeometry,
  type SystemGeometry,
} from './geometry.ts'
import { setupText } from './guitar.ts'
import { drawLearnerRows, type PlacedUnder } from './learnerRows.ts'
import { legatosReach, marksReach, tupletsReach } from './markRoom.ts'
import { drawMarks, type Marked } from './marks.ts'
import {
  drawWords,
  hasNoteWords,
  placeWords,
  wordRows,
  type MeasurePlace,
  type PlacedWords,
} from './noteWords.ts'
import { drawOctaveLines, octaveLineRows } from './octaveLines.ts'
import { drawSigns, signsRoom } from './signs.ts'
import { drawSpans, hasHairpin, hasPedalUnder } from './spans.ts'
import {
  drawExtenders,
  drawHyphens,
  drawVerseNumbers,
  type Sung,
  type SungOver,
} from './lyrics.ts'
import { SPACE, staffRows, type StaffRows } from './rows.ts'
import {
  measuresOf,
  partOf,
  soundingOf,
  staffSlots,
  tabTuning,
  type StaffSlot,
} from './staff.ts'
import {
  connect,
  dressedStave,
  placeTempo,
  signsWidth,
  systemStartWidth,
  tempoRoom,
  warningStave,
  type PartStaves,
} from './stave.ts'
import { drawAlongStrings, type OnTab } from './tabMarks.ts'
import type { StaffTuplet } from './tuplets.ts'

const STAFF_HEIGHT = 4 * SPACE
const TAB_GAP = 3 * SPACE
const TAB_LINE_GAP = 13
// VexFlow leaves four staff spaces above a stave's top line.
const STAVE_HEADROOM = 4 * SPACE
const SYSTEM_GAP = 2.5 * SPACE
// Room on the left of every system for a brace.
export const SYSTEM_INDENT = 26
const NOTE_PADDING = 12
// From the left edge of a notehead to its middle.
const HALF_HEAD = 6

// What is drawn on a system besides the music: its first measure's number,
// if it shows one, and the small 8 on an octave clef.
export type SystemMarks = { number: number | undefined; octaveMarks: boolean }

export type SystemPlan = {
  // The measures on the system, and the width each is drawn at.
  line: Line
  first: number
  widths: number[]
  rows: StaffRows[]
  // The y of each staff's top line, and its tablature: the y of the top line
  // and how many strings it has.
  tops: number[]
  tabs: ({ top: number; strings: number } | undefined)[]
  height: number
  // The width of the warning after its last measure of a new key or time on
  // the next system, or 0 when it has none.
  warningWidth: number
  // How far the page goes on from the system's left end.
  room: number
  // For each staff, the words at its notes.
  words: PlacedWords[][]
  // For each staff and voice, the held syllables whose lines are on the
  // system, those that started on an earlier one included.
  held: HeldSyllable[][][]
}

// For each voice of a staff, the held syllables that sound on any of these
// measures.
function heldOn(
  score: Score,
  slot: StaffSlot,
  first: number,
  count: number,
): HeldSyllable[][] {
  const measures = measuresOf(score, slot)
  return Array.from({ length: MAX_VOICES }, (_, voice) =>
    heldSyllables(measures, voice).filter(
      ({ from, to }) => from.measure < first + count && to.measure >= first,
    ),
  )
}

// For each staff of a system and each of its voices, the held syllables
// whose lines are on the system. The measures before it and after it decide
// them too, so they are worked out apart from the rest of its plan.
export function heldLines(
  score: Score,
  rows: StaffRows[],
  line: Line,
): HeldSyllable[][][] {
  return staffSlots(score).map((slot, index) =>
    rows[index]?.verses ? heldOn(score, slot, line.first, line.count) : [],
  )
}

// The left and the right edge of the music on a page with this much room.
function pageOf(room: number): { left: number; right: number } {
  return { left: SYSTEM_INDENT, right: SYSTEM_INDENT + room }
}

// The words at the notes of each staff of a system.
function wordsOn(
  score: Score,
  first: number,
  widths: number[],
  room: number,
): PlacedWords[][] {
  const staves = staffSlots(score).map((slot) =>
    measuresOf(score, slot).slice(first, first + widths.length),
  )
  if (!staves.some((measures) => measures.some(hasNoteWords))) return []
  let left = SYSTEM_INDENT
  const places = widths.map((width, offset): MeasurePlace => {
    const index = first + offset
    const meta = measureMetaAt(score, index)
    const start = offset === 0 ? systemStartWidth(meta.key) : 0
    const notes = left + start + signsWidth(score, index) + NOTE_PADDING
    const place = { left, notes, right: left + width }
    left += width
    return place
  })
  return staves.map((measures) => placeWords(measures, places, pageOf(room)))
}

// Where each staff of a system goes and how tall the system is, from the
// notes alone. The page has this much room for the system from its left end.
export function planSystem(
  score: Score,
  first: number,
  widths: number[],
  warningWidth: number,
  room: number,
): SystemPlan {
  const words = wordsOn(score, first, widths, room)
  const metas = score.measures.slice(first, first + widths.length)
  const slots = staffSlots(score)
  const rows = slots.map((slot, index) => {
    const part = partOf(score, slot)
    const measures = measuresOf(score, slot).slice(first, first + widths.length)
    const hand = handOf(part.staves, slot.staff)
    const at = { instrument: part.instrument, hand }
    const marks = marksReach(measures, metas, at)
    const legatos = legatosReach(measures, metas, at)
    return staffRows(
      measures,
      metas,
      {
        isTop: index === 0,
        isLower: slot.staff > 0,
        hasSetup: first === 0 && setupText(part) !== '',
        hasNoteNames: slot.staff === 0 && part.showNoteNames === true,
        hasFingerings: slot.staff === 0 && part.showFingerings === true,
        hasHairpin: hasHairpin(score, slot, first, widths.length),
        hasPedal: hasPedalUnder(score, slot, first, widths.length),
      },
      {
        above: Math.max(marks.above, legatos.above),
        below: Math.max(marks.below, legatos.below),
      },
      tupletsReach(measures, metas, at),
      octaveLineRows(score, slot, first, widths.length),
      wordRows(words[index] ?? []),
    )
  })
  const line = { first, count: widths.length }
  const tops: number[] = []
  const tabs: SystemPlan['tabs'] = []
  let y = 0
  slots.forEach((slot, index) => {
    const row = rows[index]
    if (!row) return
    y += row.above
    tops.push(y)
    y += STAFF_HEIGHT + row.below
    const tuning = tabTuning(score, slot)
    if (tuning) {
      const measures = soundingOf(score, slot)
      y += bendsRoom(measures.slice(first, first + widths.length))
      tabs.push({ top: y + TAB_GAP, strings: tuning.length })
      y += TAB_GAP + (tuning.length - 1) * TAB_LINE_GAP + 2 * SPACE
    } else {
      tabs.push(undefined)
    }
  })
  return {
    line,
    first,
    widths,
    rows,
    tops,
    tabs,
    height: y + SYSTEM_GAP,
    warningWidth,
    room,
    words,
    held: heldLines(score, rows, line),
  }
}

type Drawn = {
  engraved: EngravedStaff
  stave: Stave
  measure: StaffMeasure
}

// How much wider than they need the notes of a measure are drawn, where the
// line has room.
const EASE = 1.15

// The widths a measure's notes need at least, and how much its clef and
// signatures add in front of them.
export function measureWidth(score: Score, index: number, ease = EASE): number {
  const meta = score.measures[index]
  if (!meta) return 0
  const rows = staffRows([], [], {
    isTop: false,
    isLower: false,
    hasSetup: false,
    hasNoteNames: false,
    hasFingerings: false,
  })
  const voices: Voice[] = []
  const formatter = new Formatter()
  for (const slot of staffSlots(score)) {
    const engraved = engraveStaff(score, slot, index, rows.text, true)
    const group = [...engraved.noteVoices, ...engraved.textVoices]
    formatter.joinVoices(group)
    voices.push(...group)
    for (const tab of engraved.tabVoices) {
      formatter.joinVoices([tab])
      voices.push(tab)
    }
  }
  const notes = formatter.preCalculateMinTotalWidth(voices)
  return Math.max(
    60,
    notes * ease + signsWidth(score, index) + 2 * NOTE_PADDING,
    signsRoom(meta),
    tempoRoom(meta),
  )
}

// Each guitar's tuning and capo, over the left end of its staff.
function drawSetups(ctx: RenderContext, score: Score, plan: SystemPlan): void {
  staffSlots(score).forEach((slot, k) => {
    const top = plan.tops[k]
    const line = plan.rows[k]?.text.setup
    const text = new Element('TextNote.text')
    text.setText(setupText(partOf(score, slot)))
    if (top === undefined || line === undefined || !text.getText()) return
    text.renderText(ctx, SYSTEM_INDENT, top + line * SPACE)
  })
}

// The warning at the end of a line, on every staff.
function drawWarnings(
  ctx: RenderContext,
  score: Score,
  plan: SystemPlan,
  x: number,
): void {
  const next = plan.first + plan.widths.length
  const width = plan.warningWidth
  if (width === 0) return
  ctx.openGroup('warning')
  staffSlots(score).forEach((slot, k) => {
    const y = (plan.tops[k] ?? 0) - STAVE_HEADROOM
    warningStave(score, slot, next, { x, y, width })?.setContext(ctx).draw()
    const tab = plan.tabs[k]
    if (!tab) return
    new TabStave(x, tab.top - STAVE_HEADROOM, width, {
      numLines: tab.strings,
      leftBar: false,
      rightBar: false,
    })
      .setContext(ctx)
      .draw()
  })
  ctx.closeGroup()
}

// Draws a system of the score as it is fitted to its line. Where the events
// of a measure of rests are, and whether a measure is full, is read from the
// score as it is written.
export function drawSystem(
  ctx: RenderContext,
  score: Score,
  plan: SystemPlan,
  marks: SystemMarks,
  written: Score,
): SystemGeometry {
  const slots = staffSlots(score)
  const geometry: SystemGeometry = { height: plan.height, measures: [] }
  // For each staff and voice, the events drawn so far with their notes.
  const played: SungOver[][][] = slots.map(() => [[], []])
  // The same on each staff's tablature, where it has one.
  const onTab: OnTab[][][] = slots.map(() => [[], []])
  // For each measure and staff, the drawn notes of each voice.
  const notes: StaveNote[][][][] = []
  // For each staff, its syllables across the system.
  const sung: Sung[][] = slots.map(() => [])
  // For each staff, what stands under its notes across the system.
  const placed: PlacedUnder[][] = slots.map(() => [])
  // For each staff, its notes and rests across the system, for their marks,
  // and the tuplets those stand among.
  const marked: Marked[][] = slots.map(() => [])
  // The place among a staff's events of each note that has marks.
  const placeOf = new Map<Marked, { staff: StaffGeometry; event: number }>()
  const tuplets: StaffTuplet[][] = slots.map(() => [])
  // For each staff, what keeps the room of the words at its notes.
  const worded: (EngravedStaff['words'][number] & { offset: number })[][] =
    slots.map(() => [])
  let x = SYSTEM_INDENT
  plan.widths.forEach((width, offset) => {
    const index = plan.first + offset
    const meta = score.measures[index]
    if (!meta) return
    const staves: Stave[] = []
    const tabStaves: TabStave[] = []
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
      const place = { x, y: top - STAVE_HEADROOM, width }
      const stave = dressedStave(score, slot, index, place, {
        isSystemStart: offset === 0,
        marksLine: k === 0 ? row.text.marks : undefined,
        measureNumber: k === 0 && offset === 0 ? marks.number : undefined,
        hasOctaveMarks: marks.octaveMarks,
      })
      const part = partOf(score, slot)
      const engraved = engraveStaff(
        score,
        slot,
        index,
        row.text,
        marks.octaveMarks,
      )
      const group = [
        ...engraved.noteVoices,
        ...engraved.textVoices,
        ...engraved.roomlessVoices,
      ]
      for (const voice of group) voice.setStave(stave)
      formatter.joinVoices(group)
      voices.push(...group)
      staves.push(stave)
      drawn.push({ engraved, stave, measure })
      if (slot.staff === 0) parts.push({ part, staves: [] })
      parts.at(-1)?.staves.push(stave)
      const tabPlace = plan.tabs[k]
      if (tabPlace) {
        const tab = new TabStave(x, tabPlace.top - STAVE_HEADROOM, width, {
          numLines: tabPlace.strings,
          leftBar: offset > 0,
        })
        if (offset === 0) tab.addClef('tab')
        if (!score.measures[index + 1]) tab.setEndBarType(Barline.type.END)
        for (const voice of engraved.tabVoices) {
          voice.setStave(tab)
          formatter.joinVoices([voice])
          voices.push(voice)
        }
        staves.push(tab)
        tabStaves.push(tab)
        parts.at(-1)?.staves.push(tab)
      }
    })
    // Clefs, signatures, and first notes stand under one another.
    Stave.formatBegModifiers(staves)
    const noteStart = staves[0]?.getNoteStartX() ?? x
    const noteEnd = Math.min(...staves.map((stave) => stave.getNoteEndX()))
    formatter.format(voices, noteEnd - noteStart - 2 * NOTE_PADDING)
    // VexFlow centres a fret on the left edge of the note over it.
    for (const tab of tabStaves) tab.setNoteStartX(noteStart + HALF_HEAD)
    for (const stave of staves) {
      placeTempo(stave)
      stave.setContext(ctx).draw()
    }
    const [top] = drawn
    const signsLine = plan.rows[0]?.text.signs
    if (top && signsLine !== undefined) {
      drawSigns(ctx, top.stave, meta, signsLine, noteStart + NOTE_PADDING)
    }
    for (const voice of voices) voice.draw(ctx)
    for (const { engraved } of drawn) {
      for (const beam of engraved.beams) beam.setContext(ctx).draw()
      for (const tremolo of engraved.tremolos) tremolo.setContext(ctx).draw()
      for (const struck of engraved.struck) drawTremolo(ctx, struck)
    }
    connect(ctx, parts, score, index, offset === 0)

    geometry.measures.push({
      measure: index,
      left: x,
      right: x + width,
      noteStart,
      noteEnd,
      staves: drawn.map(({ engraved, stave, measure }, k) => ({
        top: stave.getYForLine(0),
        spacing: stave.getSpacingBetweenLines(),
        voices: engraved.isMeasureRest
          ? spreadGeometry(
              (slots[k] && measuresOf(written, slots[k])[index]) ?? measure,
              meta,
              stave,
            )
          : engraved.notes.map((notes) => notes.map(eventGeometry)),
        texts: engraved.texts.map(textGeometry),
      })),
    })
    notes.push(drawn.map(({ engraved }) => engraved.notes))
    drawn.forEach(({ engraved, stave, measure }, k) => {
      tuplets[k]?.push(...engraved.tuplets)
      for (const syllable of engraved.syllables.flat(2)) {
        sung[k]?.push({ ...syllable, stave })
      }
      for (const under of engraved.under) {
        const note = engraved.notes[under.voice]?.[under.event]
        if (note) placed[k]?.push({ under, x: eventGeometry(note).x })
      }
      worded[k]?.push(...engraved.words.map((one) => ({ ...one, offset })))
      const slot = slots[k]
      const voices = voicesIn(measure)
      measure.voices.forEach((voice, v) => {
        const held = voice.events.findIndex(({ fermata }) => fermata)
        voice.events.forEach((event, e) => {
          const syllables = engraved.syllables[v]?.[e] ?? []
          const note = engraved.notes[v]?.[e]
          played[k]?.[v]?.push({
            event,
            note,
            stave,
            syllables,
            measure: index,
            index: e,
          })
          const heard = slot && soundingOf(score, slot)[index]
          onTab[k]?.[v]?.push({
            event: heard?.voices[v]?.events[e] ?? event,
            note: engraved.tabNotes[v]?.[e],
          })
          // A measure drawn as one rest shows the fermata of its rests there,
          // once.
          const shown = note ?? (e === held ? engraved.measureRest : undefined)
          if (!shown || !slot) return
          const { instrument, staves } = partOf(score, slot)
          const one: Marked = {
            event,
            note: shown,
            stave,
            instrument,
            hand: handOf(staves, slot.staff),
            voice: v,
            voices,
          }
          marked[k]?.push(one)
          const drawnStaff = geometry.measures.at(-1)?.staves[k]
          if (drawnStaff) placeOf.set(one, { staff: drawnStaff, event: e })
        })
      })
    })
    x += width
  })
  drawWarnings(ctx, score, plan, x)
  for (const line of sung) {
    drawHyphens(ctx, line)
    drawVerseNumbers(ctx, line)
  }
  played.forEach((voices, k) => {
    const rows = plan.rows[k]
    if (!rows) return
    voices.forEach((events, v) => {
      const held = plan.held[k]?.[v] ?? []
      drawExtenders(ctx, events, held, (verse) => lyricLine(rows.text, verse))
    })
  })
  placed.forEach((notes, k) => {
    const rows = plan.rows[k]
    const top = plan.tops[k]
    if (rows && top !== undefined) drawLearnerRows(ctx, notes, rows, top)
  })
  plan.words.forEach((words, k) => {
    const top = plan.tops[k]
    const text = plan.rows[k]?.text
    if (top === undefined || !text) return
    for (const one of words) {
      const kept = worded[k]?.find(
        ({ offset, voice, event }) =>
          offset === one.offset && voice === one.voice && event === one.event,
      )
      if (kept) drawWords(ctx, one, kept.note, { top, text }, pageOf(plan.room))
    }
  })
  if (plan.first === 0) drawSetups(ctx, score, plan)
  drawSpans(ctx, score, plan.rows, geometry)
  drawOctaveLines(ctx, score, plan.rows, geometry)
  // The events of a voice beside the system, for what comes in from the one
  // before it and goes out to the one after it.
  const besideOf = (k: number, v: number) => {
    const measures = slots[k] ? soundingOf(score, slots[k]) : []
    const events = played[k]?.[v] ?? []
    const eventsIn = (measure: number) =>
      measures[measure]?.voices[v]?.events ?? []
    const after = plan.first + plan.widths.length
    return {
      // Only a voice that starts and ends with the system goes on past it.
      before:
        events[0]?.measure === plan.first
          ? eventsIn(plan.first - 1).at(-1)
          : undefined,
      after:
        events.at(-1)?.measure === after - 1 ? eventsIn(after)[0] : undefined,
    }
  }
  const slurs = played.map((voices, k) =>
    voices.flatMap((events, v) => {
      const { before } = besideOf(k, v)
      const leadsIn = before?.notes.some(({ legato }) => legato) ?? false
      return [
        ...drawSlurs(ctx, events),
        ...drawLegatoSlurs(ctx, events, leadsIn),
      ]
    }),
  )
  const [firstMeasure, lastMeasure] = [
    geometry.measures[0],
    geometry.measures.at(-1),
  ]
  if (firstMeasure && lastMeasure) {
    const edges = { left: firstMeasure.noteStart, right: lastMeasure.noteEnd }
    played.forEach((voices, k) => {
      const slot = slots[k]
      const part = slot && partOf(score, slot)
      const neck = part && neckOf(part)
      const tuning = slot && tabTuning(score, slot)
      voices.forEach((events, v) => {
        const beside = besideOf(k, v)
        drawGlissandos(ctx, events, edges, beside.before?.glissando)
        if (neck) drawSlides(ctx, events, beside, neck, edges)
        if (!tuning) return
        const frets = onTab[k]?.[v] ?? []
        const shown = { tuning, capo: part?.capo ?? 0 }
        drawAlongStrings(ctx, frets, beside, shown, edges)
      })
    })
  }
  const ties = score.parts.map((part, partIndex) => {
    const own = notes.map((staves) =>
      staves.filter((_, k) => slots[k]?.part === partIndex),
    )
    return drawTies(ctx, part, plan.first, own)
  })
  slots.forEach(({ part }, k) => {
    const curves = [...(slurs[k] ?? []), ...(ties[part] ?? [])]
    const fingers = drawMarks(ctx, marked[k] ?? [], tuplets[k] ?? [], curves)
    for (const { marked: one, x, y, w, h } of fingers) {
      const place = placeOf.get(one)
      if (!place) continue
      const { staff, event } = place
      const box = { x, y, w, h }
      staff.texts.push({ kind: 'finger', voice: one.voice, event, box })
    }
    drawBreaks(ctx, marked[k] ?? [])
  })
  return geometry
}
