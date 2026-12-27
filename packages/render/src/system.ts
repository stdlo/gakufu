// One system: a line of measures across every staff of the score, laid
// out, drawn, and measured so clicks and cursors can be placed on it.

import {
  eventStarts,
  measureTicks,
  midiNumber,
  voiceFullness,
  type Event,
  type KeySignature,
  type MeasureMeta,
  type Part,
  type Score,
  type StaffMeasure,
} from '@gakufu/core'
import {
  Barline,
  Curve,
  Formatter,
  Stave,
  StaveConnector,
  StaveTie,
  TabStave,
  VoltaType,
  type RenderContext,
  type StaveConnectorType,
  type StaveNote,
  type Voice,
} from 'vexflow/bravura'
import type { Line } from './breakLines.ts'
import {
  engraveStaff,
  keyName,
  vexClef,
  type EngravedStaff,
  type Syllable,
} from './engrave.ts'
import { SPACE, staffRows, type StaffRows } from './rows.ts'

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

export type EventGeometry = {
  // The middle of the notehead, and the box around the whole note.
  x: number
  left: number
  right: number
  top: number
  bottom: number
}

export type StaffGeometry = {
  // The y of the top staff line, and the distance between two lines.
  top: number
  spacing: number
  // For each voice, each event.
  voices: EventGeometry[][]
}

export type MeasureGeometry = {
  measure: number
  left: number
  right: number
  // Where the notes start and end, inside the clef and the barlines.
  noteStart: number
  noteEnd: number
  staves: StaffGeometry[]
}

export type SystemGeometry = { height: number; measures: MeasureGeometry[] }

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

function sameKey(a: MeasureMeta, b: MeasureMeta | undefined): boolean {
  return a.key.fifths === b?.key.fifths
}

function sameTime(a: MeasureMeta, b: MeasureMeta | undefined): boolean {
  return a.time.beats === b?.time.beats && a.time.beatType === b.time.beatType
}

function sameEnding(a: MeasureMeta | undefined, b: MeasureMeta): boolean {
  return a?.ending?.join() === b.ending?.join()
}

// The clef, signatures, barlines, and marks one measure's stave carries.
function dressStave(
  stave: Stave,
  score: Score,
  index: number,
  clefs: {
    now: StaffMeasure['clef']
    before: StaffMeasure['clef'] | undefined
  },
  isSystemStart: boolean,
  // The line the top of tempo marks and ending brackets sits on, for the
  // staff that carries them.
  marksLine: number | undefined,
): void {
  const meta = score.measures[index]
  if (!meta) return
  const before = score.measures[index - 1]
  const after = score.measures[index + 1]
  if (isSystemStart || clefs.now !== clefs.before) {
    stave.addClef(
      vexClef(clefs.now),
      'default',
      clefs.now === 'treble8vb' ? '8vb' : undefined,
    )
  }
  if (isSystemStart ? meta.key.fifths !== 0 : !sameKey(meta, before)) {
    stave.addKeySignature(
      keyName(meta.key),
      isSystemStart || !before ? undefined : keyName(before.key),
    )
  }
  if (!sameTime(meta, before)) {
    stave.addTimeSignature(`${meta.time.beats}/${meta.time.beatType}`)
  }
  if (meta.repeatStart) stave.setBegBarType(Barline.type.REPEAT_BEGIN)
  if (meta.repeatEnd) stave.setEndBarType(Barline.type.REPEAT_END)
  else if (!after) stave.setEndBarType(Barline.type.END)
  if (marksLine === undefined) return
  if (isSystemStart && index > 0) stave.setMeasure(index + 1)
  const marksTop = stave.getYForLine(marksLine)
  if (meta.tempo !== undefined) {
    stave.setTempo(
      { bpm: meta.tempo, duration: 'q' },
      marksTop + 1.6 * SPACE - stave.getYForTopText(1),
    )
  }
  if (meta.ending) {
    const begins = !sameEnding(before, meta)
    const ends = !after || !sameEnding(after, meta)
    const type = begins
      ? ends
        ? VoltaType.BEGIN_END
        : VoltaType.BEGIN
      : ends
        ? VoltaType.END
        : VoltaType.MID
    stave.setVoltaType(
      type,
      begins ? `${meta.ending.join(', ')}.` : '',
      marksTop - stave.getYForTopText(stave.getNumLines()),
    )
  }
}

type Drawn = {
  engraved: EngravedStaff
  stave: Stave
  measure: StaffMeasure
}

function eventGeometry(note: StaveNote): EventGeometry {
  const box = note.getBoundingBox()
  return {
    x: (note.getNoteHeadBeginX() + note.getNoteHeadEndX()) / 2,
    left: box.getX(),
    right: box.getX() + box.getW(),
    top: box.getY(),
    bottom: box.getY() + box.getH(),
  }
}

// A measure drawn as one centred rest still has its events, so each
// gets a place across the measure by when it starts.
function spreadGeometry(
  measure: StaffMeasure,
  meta: MeasureMeta,
  stave: Stave,
): EventGeometry[][] {
  const whole = measureTicks(meta.time)
  const from = stave.getNoteStartX()
  const to = stave.getNoteEndX()
  return measure.voices.map((voice) =>
    eventStarts(voice)
      .slice(0, -1)
      .map((start) => {
        const x = from + (Math.min(start, whole) / whole) * (to - from)
        return {
          x,
          left: x - 6,
          right: x + 6,
          top: stave.getYForLine(0),
          bottom: stave.getYForLine(4),
        }
      }),
  )
}

// The index of each note of an event among its noteheads, lowest first,
// which is how VexFlow numbers them.
function headIndexes(event: Event): number[] {
  const order = event.notes
    .map((note, index) => ({ midi: midiNumber(note), index }))
    .toSorted((a, b) => a.midi - b.midi)
  const indexes: number[] = []
  order.forEach((entry, head) => {
    indexes[entry.index] = head
  })
  return indexes
}

type Played = { event: Event; note: StaveNote | undefined }

// Ties and slurs along one voice of one staff, across the system's
// measures. One that leaves or enters the system is drawn to its edge.
function drawCurves(
  ctx: RenderContext,
  played: Played[],
  before: Event | undefined,
): void {
  let slurFrom: StaveNote | undefined
  let slurOpen = false
  played.forEach(({ event, note }, position) => {
    if (!note) return
    const earlier = position === 0 ? before : played[position - 1]?.event
    const earlierNote = position === 0 ? undefined : played[position - 1]?.note
    const heads = headIndexes(event)
    event.notes.forEach((pitch, index) => {
      const tiedFrom = earlier?.notes.findIndex(
        (other) => other.tieToNext && midiNumber(other) === midiNumber(pitch),
      )
      if (earlier && tiedFrom !== undefined && tiedFrom >= 0) {
        const head = heads[index] ?? 0
        new StaveTie({
          firstNote: earlierNote ?? null,
          lastNote: note,
          firstIndexes: [headIndexes(earlier)[tiedFrom] ?? 0],
          lastIndexes: [head],
        })
          .setContext(ctx)
          .draw()
      }
      const isLast = position === played.length - 1
      if (pitch.tieToNext && isLast) {
        const head = heads[index] ?? 0
        new StaveTie({
          firstNote: note,
          lastNote: null,
          firstIndexes: [head],
          lastIndexes: [head],
        })
          .setContext(ctx)
          .draw()
      }
    })
    if (event.slurStart) {
      slurFrom = note
      slurOpen = true
    }
    if (event.slurEnd) {
      new Curve(slurOpen ? slurFrom : undefined, note, {})
        .setContext(ctx)
        .draw()
      slurOpen = false
      slurFrom = undefined
    }
  })
  if (slurOpen) new Curve(slurFrom, undefined, {}).setContext(ctx).draw()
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
    )
    modifiers = Math.max(modifiers, stave.getNoteStartX())
  }
  const notes = formatter.preCalculateMinTotalWidth(voices)
  return Math.max(60, notes * 1.15 + modifiers + 2 * NOTE_PADDING)
}

// What a system adds in front of its first measure: a clef and a key
// signature of so many sharps or flats.
export function systemStartWidth(key: KeySignature): number {
  const stave = new Stave(0, 0, 400)
  stave.addClef('treble')
  if (key.fifths !== 0) stave.addKeySignature(keyName(key))
  return stave.getNoteStartX()
}

// A bar over a staff's measure whose notes don't add up to its time
// signature, in a group the page colours: `short` or `long`. A pickup may
// be short.
function flagFullness(
  ctx: RenderContext,
  stave: Stave,
  measure: StaffMeasure,
  meta: MeasureMeta,
): void {
  const fullness = measure.voices
    .map((voice) => voiceFullness(voice, meta.time))
    .find((found) => found !== 'full')
  if (!fullness || (fullness === 'under' && meta.pickup)) return
  ctx.openGroup(fullness === 'under' ? 'short' : 'long')
  ctx.fillRect(
    stave.getX() + 4,
    stave.getYForLine(0) - SPACE,
    stave.getWidth() - 8,
    3,
  )
  ctx.closeGroup()
}

type Sung = Syllable & { stave: Stave }

// The hyphens of words sung over several notes, each drawn midway
// between its syllable and the next one of the verse. After the last
// syllable of a system it follows its syllable closely.
function drawHyphens(ctx: RenderContext, sung: Sung[]): void {
  const verses = new Set(sung.map((syllable) => syllable.verse))
  for (const verse of verses) {
    const line = sung.filter((syllable) => syllable.verse === verse)
    line.forEach((syllable, index) => {
      if (!syllable.hyphenAfter) return
      const box = syllable.note.getBoundingBox()
      const end = box.getX() + box.getW()
      const next = line[index + 1]?.note.getBoundingBox()
      ctx.save()
      ctx.setFont(syllable.note.fontInfo)
      const width = ctx.measureText('-').width
      const x = next ? (end + next.getX() - width) / 2 : end + 2
      ctx.fillText('-', x, syllable.stave.getYForLine(syllable.line))
      ctx.restore()
    })
  }
}

type PartStaves = { part: Part; staves: Stave[] }

// The lines that join staves: a line down the left of the whole system,
// a brace on a piano's two staves, and each barline carried across the
// staves of its part.
function connect(
  ctx: RenderContext,
  parts: PartStaves[],
  meta: MeasureMeta,
  isSystemStart: boolean,
  isLastMeasure: boolean,
): void {
  const join = (staves: Stave[], type: StaveConnectorType) => {
    const top = staves[0]
    const bottom = staves.at(-1)
    if (!top || !bottom || top === bottom) return
    new StaveConnector(top, bottom).setType(type).setContext(ctx).draw()
  }
  if (isSystemStart) {
    join(
      parts.flatMap((entry) => entry.staves),
      'singleLeft',
    )
  }
  for (const { part, staves } of parts) {
    if (isSystemStart && part.instrument === 'piano') join(staves, 'brace')
    if (meta.repeatStart) join(staves, 'boldDoubleLeft')
    join(
      staves,
      meta.repeatEnd || isLastMeasure ? 'boldDoubleRight' : 'singleRight',
    )
  }
}

export function drawSystem(
  ctx: RenderContext,
  score: Score,
  plan: SystemPlan,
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
    for (const stave of staves) stave.setContext(ctx).draw()
    for (const voice of voices) voice.draw(ctx)
    for (const { engraved } of drawn) {
      for (const beam of engraved.beams) beam.setContext(ctx).draw()
      for (const tuplet of engraved.tuplets) tuplet.setContext(ctx).draw()
    }
    connect(ctx, parts, meta, offset === 0, !score.measures[index + 1])
    for (const { stave, measure } of drawn)
      flagFullness(ctx, stave, measure, meta)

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
