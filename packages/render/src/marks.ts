// What is printed over or under a note besides its articulations: a
// keyboard player's finger numbers, a guitarist's plucking fingers,
// ornaments, tuplets, and fermatas. They are placed once the notes, beams, slurs, and ties have
// theirs, so each stands clear of them.

import {
  SIDES,
  type Alter,
  type Event,
  type OrnamentKind,
  type Side,
} from '@gakufu/core'
import {
  Element,
  type RenderContext,
  type Stave,
  type StaveNote,
} from 'vexflow/bravura'
import { BEND_HEIGHT } from './bends.ts'
import { clearOf, type Box } from './clearance.ts'
import {
  CIRCLED_FINGER_HEIGHT,
  FERMATA_HEIGHT,
  FINGER_HEIGHT,
  FINGER_SIZE,
  MARK_GAP,
  marksOn,
  ORNAMENT_HEIGHT,
  ORNAMENT_SIGN_HEIGHT,
  PLUCK_HEIGHT,
  type MarkKind,
  type MarkPlace,
  type WrittenMark,
} from './markRoom.ts'
import { SPACE } from './rows.ts'
import type { StaffTuplet } from './tuplets.ts'

// The fermata's two characters in the music font.
const FERMATA_ABOVE = '\uE4C0'
const FERMATA_BELOW = '\uE4C1'
// How far a letter such as p hangs under the line it is written on.
const DESCENDER = 0.3 * SPACE
// Which way on the page is out from the staff.
const OUTWARD: Record<Side, number> = { above: -1, below: 1 }

// A drawn note or rest, with its place among the staves and voices.
export type Marked = MarkPlace & {
  event: Event
  note: StaveNote
  stave: Stave
}

type Mark = {
  text: Element
  // From the edge nearer the note to the far one.
  height: number
  // From the nearer edge to the line the text is written on.
  baseline: (side: Side) => number
  // Whether a circle as high as the mark is round the text.
  isCircled?: boolean
}

function fingerMark(finger: string, isCircled = false): Mark {
  const height = isCircled ? CIRCLED_FINGER_HEIGHT : FINGER_HEIGHT
  const around = (height - FINGER_HEIGHT) / 2
  const text = new Element('TextNote.text')
  text.setFontSize(FINGER_SIZE)
  text.setText(finger)
  return {
    text,
    height: height * SPACE,
    baseline: (side) =>
      (side === 'above' ? around : around + FINGER_HEIGHT) * SPACE,
    isCircled,
  }
}

function pluckMark(letter: string): Mark {
  const text = new Element('TextNote.text')
  text.setFont(undefined, FINGER_SIZE, undefined, 'italic')
  text.setText(letter)
  return {
    text,
    height: PLUCK_HEIGHT * SPACE,
    baseline: (side) =>
      side === 'above' ? DESCENDER : PLUCK_HEIGHT * SPACE - DESCENDER,
  }
}

// The sign's arc opens toward its note, and the font draws either one
// from the edge that is nearer the note.
function fermataMark(side: Side): Mark {
  const text = new Element('Articulation')
  text.setText(side === 'above' ? FERMATA_ABOVE : FERMATA_BELOW)
  return {
    text,
    height: FERMATA_HEIGHT * SPACE,
    baseline: () => 0,
  }
}

// Each ornament's character in the music font, which draws it up from the
// line it is written on. A mordent's stroke hangs under that line.
const ORNAMENT_SIGNS: Record<OrnamentKind, string> = {
  trill: '\uE566',
  mordent: '\uE56D',
  invertedMordent: '\uE56C',
  turn: '\uE567',
  invertedTurn: '\uE568',
}
const MORDENT_STROKE = 0.25 * SPACE

function ornamentMark(kind: OrnamentKind): Mark {
  const text = new Element('Ornament')
  text.setText(ORNAMENT_SIGNS[kind])
  return {
    text,
    height: ORNAMENT_HEIGHT[kind] * SPACE,
    baseline: () => (kind === 'mordent' ? MORDENT_STROKE : 0),
  }
}

// The accidentals of the music font, by how far each alters a note, each
// with how far it hangs under the line it is written on, in spaces, at the
// size it has over an ornament: two thirds of its size before a note.
const ACCIDENTAL_SIGNS: Record<Alter, { sign: string; hangs: number }> = {
  '-2': { sign: '\uE264', hangs: 0.5 },
  '-1': { sign: '\uE260', hangs: 0.5 },
  '0': { sign: '\uE261', hangs: 0.95 },
  '1': { sign: '\uE262', hangs: 0.95 },
  '2': { sign: '\uE263', hangs: 0.35 },
}
const ORNAMENT_SIGN_SIZE = 20

function ornamentSignMark(alter: Alter): Mark {
  const text = new Element('Accidental')
  text.setFontSize(ORNAMENT_SIGN_SIZE)
  const { sign, hangs } = ACCIDENTAL_SIGNS[alter]
  text.setText(sign)
  return {
    text,
    height: ORNAMENT_SIGN_HEIGHT * SPACE,
    baseline: () => hangs * SPACE,
  }
}

// One wave of a trill's line in the music font, which the line repeats.
const WAVE = '\uEAA4'
// The line starts this far after the trill's letters, at this height over
// the line they are written on, and ends this far before what follows.
const LINE_GAP = 0.25 * SPACE
const LINE_RISE = 0.3 * SPACE
const LINE_END = 0.75 * SPACE

// Where the time of a note ends on the page: at the next note or rest of
// its voice in its measure, or with none at the measure's end.
export function endOf(marked: Marked, notes: Marked[]): number {
  const from = marked.note.getAbsoluteX()
  const later = notes
    .filter(
      (other) =>
        other.stave === marked.stave &&
        other.voice === marked.voice &&
        other.note.getAbsoluteX() > from,
    )
    .map((other) => other.note.getAbsoluteX())
  return Math.min(...later, marked.stave.getX() + marked.stave.getWidth())
}

// A trill's wavy line, from its letters to the end of its note, in whole
// waves.
function drawTrillLine(
  ctx: RenderContext,
  from: number,
  baseline: number,
  until: number,
): void {
  const wave = new Element('Ornament')
  wave.setText(WAVE)
  const start = from + LINE_GAP
  const waves = Math.floor((until - LINE_END - start) / wave.getWidth())
  if (waves < 1) return
  wave.setText(WAVE.repeat(waves))
  wave.renderText(ctx, start, baseline - LINE_RISE)
}

function drawCircle(
  ctx: RenderContext,
  x: number,
  y: number,
  radius: number,
): void {
  ctx.beginPath()
  ctx.arc(x, y, radius, 0, 2 * Math.PI, false)
  ctx.stroke()
}

// A bend is drawn with its note, and here only keeps the others clear of it.
type StackedMark = Exclude<WrittenMark, { kind: 'bend' }>

function markOf(written: StackedMark, side: Side): Mark {
  switch (written.kind) {
    case 'finger':
      return fingerMark(written.text, written.isCircled)
    case 'pluck':
      return pluckMark(written.text)
    case 'ornament':
      return ornamentMark(written.ornament)
    case 'ornamentSign':
      return ornamentSignMark(written.alter)
    case 'fermata':
      return fermataMark(side)
  }
}

// Where a note's heads and its stem, with its flag or beam, end on a side,
// or the staff's outer line when they are inside it.
function edgeOf({ note, stave }: Marked, side: Side): number {
  const ys = note.getYs().flatMap((y) => [y - SPACE / 2, y + SPACE / 2])
  // A beam slants, so a mark keeps clear of the whole of it.
  const stemmed = note.getBeam()?.getNotes() ?? (note.hasStem() ? [note] : [])
  for (const one of stemmed) {
    const { topY, baseY } = one.getStemExtents()
    ys.push(topY, baseY)
  }
  return side === 'above'
    ? Math.min(stave.getYForLine(0), ...ys)
    : Math.max(stave.getYForLine(4), ...ys)
}

// A note's heads and its stem, which a fermata over the next note may reach.
function shapeOf(note: StaveNote): Box[] {
  if (note.isRest()) return []
  const left = note.getNoteHeadBeginX()
  const heads = note.getYs().map((y) => ({
    x: left,
    y: y - SPACE / 2,
    w: note.getNoteHeadEndX() - left,
    h: SPACE,
  }))
  if (!note.hasStem()) return heads
  const { topY, baseY } = note.getStemExtents()
  const stem = {
    x: note.getStemX(),
    y: Math.min(topY, baseY),
    w: 0,
    h: Math.abs(topY - baseY),
  }
  return [...heads, stem]
}

// The signs by a note's heads that a mark may meet: its articulations, and
// the accidentals a wide fermata reaches over.
function signsOf(note: StaveNote): Box[] {
  return ['Articulation', 'Accidental'].flatMap((kind) =>
    note.getModifiersByType(kind).map((sign) => sign.getBoundingBox()),
  )
}

// A mark where it was drawn.
type DrawnMark = Box & { kind: MarkKind; marked: Marked }

// The marks on one side of a note, and where the next of them starts.
type Stack = {
  marked: Marked
  side: Side
  marks: StackedMark[]
  edge: number
}

function stacksOf(marked: Marked): Stack[] {
  return SIDES.map((side) => {
    const all = marksOn(marked.event, side, marked)
    const marks = all.filter((mark) => mark.kind !== 'bend')
    const past = marks.length < all.length ? BEND_HEIGHT : 0
    return {
      marked,
      side,
      marks,
      edge: edgeOf(marked, side) + OUTWARD[side] * (past + MARK_GAP) * SPACE,
    }
  }).filter(({ marks }) => marks.length > 0)
}

// Draws the marks of these kinds in a stack, from the nearest to its note
// outward, and gives back where they stand. `notes` are all the notes of
// the staff, which say where a trill's wavy line ends.
function drawStack(
  ctx: RenderContext,
  stack: Stack,
  kinds: MarkKind[],
  inTheWay: Box[],
  notes: Marked[] = [],
): DrawnMark[] {
  const { marked, side, marks } = stack
  const { note } = marked
  const x = (note.getNoteHeadBeginX() + note.getNoteHeadEndX()) / 2
  return marks
    .filter(({ kind }) => kinds.includes(kind))
    .map((written) => {
      const { kind } = written
      const { text, height, baseline, isCircled } = markOf(written, side)
      const width = Math.max(text.getWidth(), isCircled ? height : 0)
      const left = x - width / 2
      const span = { left, right: left + width, height }
      const from = clearOf(inTheWay, side, stack.edge, span)
      ctx.openGroup(kind)
      text.renderText(
        ctx,
        x - text.getWidth() / 2,
        from + OUTWARD[side] * baseline(side),
      )
      if (isCircled) {
        drawCircle(ctx, x, from + (OUTWARD[side] * height) / 2, height / 2)
      }
      if (kind === 'ornament' && marked.event.ornament?.line) {
        drawTrillLine(ctx, left + width, from, endOf(marked, notes))
      }
      ctx.closeGroup()
      const to = from + OUTWARD[side] * height
      stack.edge = to + OUTWARD[side] * MARK_GAP * SPACE
      return {
        ...{ kind, marked },
        ...{ x: left, y: Math.min(from, to), w: width, h: height },
      }
    })
}

// Moves a tuplet's number and bracket out past the fingers of its notes. It
// keeps clear of them from its first note to its last, though a number alone
// is narrower, so it never stands in line with them to be read as one.
function clearFingers(
  tuplet: StaffTuplet,
  fingers: Box[],
  inTheWay: Box[],
): void {
  const side = tuplet.getSide()
  const { x, y, w, h } = tuplet.getBoundingBox()
  const notes = tuplet.getNotes()
  const span = {
    left: Math.min(x, ...notes.map((note) => note.getTieLeftX())),
    right: Math.max(x + w, ...notes.map((note) => note.getTieRightX())),
    height: h,
  }
  const edge = side === 'above' ? y + h : y
  if (clearOf(fingers, side, edge, span) === edge) return
  tuplet.moveBy(clearOf([...fingers, ...inTheWay], side, edge, span) - edge)
}

// The marks that belong to one note and stand next to it.
const NEAR_THE_NOTE: MarkKind[] = [
  'finger',
  'pluck',
  'ornament',
  'ornamentSign',
]

// Draws the tuplets of one staff's notes across a system, and the notes'
// marks. A finger belongs to its note and stands next to it, a tuplet's number
// and bracket go around the fingers, and a fermata is outside them all.
// `curves` is where the slurs and ties by the staff run. Gives back where the
// fingers of either hand stand.
export function drawMarks(
  ctx: RenderContext,
  notes: Marked[],
  tuplets: StaffTuplet[],
  curves: Box[],
): DrawnMark[] {
  const stacks = notes.flatMap(stacksOf)
  const inTheWay = [...curves, ...notes.flatMap(({ note }) => signsOf(note))]
  const fingers = stacks.flatMap((stack) =>
    drawStack(ctx, stack, NEAR_THE_NOTE, inTheWay, notes),
  )
  for (const tuplet of tuplets) {
    clearFingers(tuplet, fingers, inTheWay)
    tuplet.setContext(ctx).draw()
  }
  const around = tuplets.map((tuplet) => tuplet.getBoundingBox())
  const shapes = notes.flatMap(({ note }) => shapeOf(note))
  inTheWay.push(...fingers, ...around, ...shapes)
  for (const stack of stacks) {
    // Fermatas on short notes in a row are wider than the notes are apart.
    inTheWay.push(...drawStack(ctx, stack, ['fermata'], inTheWay))
  }
  return fingers.filter(({ kind }) => kind === 'finger' || kind === 'pluck')
}
