// What a spread chord, a tremolo, a glissando, and a guitarist's slide add to
// the drawn notes: VexFlow's arpeggio sign and its strokes between two notes,
// and the strokes through a stem and the line of a glissando or a slide,
// which are drawn here.

import {
  legatoPairs,
  tremoloEnds,
  type Event,
  type Neck,
  type TremoloStrokes,
} from '@gakufu/core'
import {
  AlternatingTremolo,
  Element,
  Stem,
  Stroke,
  type RenderContext,
  type StaveNote,
  type TabNote,
} from 'vexflow/bravura'
import type { SungOver } from './lyrics.ts'
import { SPACE } from './space.ts'
import { headIndexes } from './staveNote.ts'

// The sign before a spread chord, as long as the chord is tall. VexFlow
// names its signs for the hand's stroke across a guitar's strings, so the
// one with the arrow down is its roll up.
export function addArpeggio(note: StaveNote | TabNote, event: Event): void {
  if (!event.arpeggio) return
  const type =
    event.arpeggio === 'down'
      ? Stroke.Type.ROLL_UP
      : Stroke.Type.ARPEGGIO_DIRECTIONLESS
  note.addModifier(new Stroke(type, { allVoices: false }), 0)
}

// A tremolo's strokes through a stem in the music font, one character for
// each count, each drawn about the middle of its strokes.
const STROKES: Record<TremoloStrokes, string> = {
  1: '\uE220',
  2: '\uE221',
  3: '\uE222',
}
// How much of a stem a flag or a beam takes at its tip, and how much a
// notehead takes at its other end.
const BEAM_ROOM = 0.75 * SPACE
const HEAD_ROOM = SPACE
// How far from a whole note the middle of its strokes is, for each stroke
// more than none.
const STROKE_STEP = 0.75 * SPACE

// A note with a tremolo's strokes through its stem, and how many flags or
// beams the stem has.
export type Struck = { note: StaveNote; strokes: TremoloStrokes; beams: number }

// Draws the strokes of a tremolo on a note that is already drawn, with its
// beam: across the stem, midway between the notehead and the flag or beam,
// which is where Gould and MuseScore have them, or the stem's tip. A whole
// note has them over or under it, where its stem would be.
export function drawTremolo(
  ctx: RenderContext,
  { note, strokes, beams }: Struck,
): void {
  const sign = new Element('Tremolo').setText(STROKES[strokes])
  const up = note.getStemDirection() === Stem.UP ? -1 : 1
  ctx.openGroup('tremolo')
  if (note.hasStem()) {
    const { topY: tip, baseY: head } = note.getStemExtents()
    const from = head + up * HEAD_ROOM
    const to = tip - up * beams * BEAM_ROOM
    sign.renderText(ctx, note.getStemX(), (from + to) / 2)
  } else {
    const ys = note.getYs()
    const edge = up < 0 ? Math.min(...ys) : Math.max(...ys)
    const away = HEAD_ROOM + (strokes * STROKE_STEP) / 2
    const middle = note.getAbsoluteX() + note.getGlyphWidth() / 2
    sign.renderText(ctx, middle, edge + up * away)
  }
  ctx.closeGroup()
}

// The middle line of a staff, as VexFlow counts its lines from the bottom.
const MIDDLE_LINE = 3

// How far the note of a chord that is farthest from the middle of the staff
// is from it: over it when more than nothing, under it when less.
function reach(note: StaveNote): number {
  const lines = note.getKeyProps().map(({ line }) => line - MIDDLE_LINE)
  const [low = 0, high = 0] = [Math.min(...lines), Math.max(...lines)]
  return high > -low ? high : low
}

// The tremolos between two notes of one voice in a measure. Both stems go
// the way a beam over the two would have them: the way of the note
// farther from the middle of the staff, unless the voice says.
export function tremolosBetween(
  events: Event[],
  notes: StaveNote[],
  isAmongVoices: boolean,
): AlternatingTremolo[] {
  return tremoloEnds(events).flatMap((end, index) => {
    const [first, last] = [notes[index], notes[index + 1]]
    const strokes = events[index]?.tremoloToNext
    if (end !== 'start' || !first || !last || !strokes) return []
    if (!isAmongVoices) {
      const [a, b] = [reach(first), reach(last)]
      const farther = Math.abs(a) >= Math.abs(b) ? a : b
      const direction = farther > 0 ? Stem.DOWN : Stem.UP
      first.setStemDirection(direction)
      last.setStemDirection(direction)
    }
    return [new AlternatingTremolo(first, last, strokes)]
  })
}

// One wave of a glissando's wavy line in the music font.
const WAVE = '\uEAAF'
// A glissando's line starts and ends this far from its notes.
export const LINE_GAP = 0.4 * SPACE
const LINE_WIDTH = 1.2
// How far a line that leaves or enters the system rises or falls: it has
// no second note there to lead to.
export const OPEN_END = SPACE

type Point = { x: number; y: number }

// Where a system's notes start and end.
export type Edges = { left: number; right: number }

function topHead(note: StaveNote): number {
  return Math.min(...note.getYs())
}

// Draws the line of a glissando or of a guitarist's slide.
export function drawLine(
  ctx: RenderContext,
  from: Point,
  to: Point,
  isWavy: boolean,
): void {
  ctx.openGroup('glissando')
  if (isWavy) {
    const wave = new Element('Ornament').setText(WAVE)
    const length = Math.hypot(to.x - from.x, to.y - from.y)
    const waves = Math.max(1, Math.floor(length / wave.getWidth()))
    wave.setText(WAVE.repeat(waves))
    const angle = Math.atan2(to.y - from.y, to.x - from.x)
    ctx.openRotation((angle * 180) / Math.PI, from.x, from.y)
    wave.renderText(ctx, from.x, from.y)
    ctx.closeRotation()
  } else {
    ctx.save()
    ctx.setLineWidth(LINE_WIDTH)
    ctx.beginPath()
    ctx.moveTo(from.x, from.y)
    ctx.lineTo(to.x, to.y)
    ctx.stroke()
    ctx.restore()
  }
  ctx.closeGroup()
}

// Whether one event of a voice comes straight after another: the next in
// its measure, or the first of the measure after.
function follows(before: SungOver, after: SungOver): boolean {
  return after.measure === before.measure
    ? after.index === before.index + 1
    : after.measure === before.measure + 1 && after.index === 0
}

// The glissandos along one voice of one staff, across the system's
// measures: each a line from the top note of its event to the top note of
// the next. One that leaves the system is drawn to `right`, its edge, and
// with `entering`, the one from the system before comes in from `left`.
export function drawGlissandos(
  ctx: RenderContext,
  played: SungOver[],
  edges: Edges,
  entering: Event['glissando'],
): void {
  const [first] = played
  if (entering && first?.note && first.event.notes.length > 0) {
    const to = {
      x: first.note.getTieLeftX() - LINE_GAP,
      y: topHead(first.note),
    }
    drawLine(
      ctx,
      { x: edges.left, y: to.y + OPEN_END },
      to,
      entering === 'wavy',
    )
  }
  played.forEach((leaving, index) => {
    const { event, note } = leaving
    if (!event.glissando || !note) return
    const from = { x: note.getTieRightX() + LINE_GAP, y: topHead(note) }
    const next = played[index + 1]
    const isWavy = event.glissando === 'wavy'
    if (!next) {
      drawLine(ctx, from, { x: edges.right, y: from.y - OPEN_END }, isWavy)
    } else if (next.note && follows(leaving, next)) {
      const to = {
        x: next.note.getTieLeftX() - LINE_GAP,
        y: topHead(next.note),
      }
      if (to.x > from.x) drawLine(ctx, from, to, isWavy)
    }
  })
}

// The slides along one voice of one staff, each a line from the head of a
// note to the head of the one it leads to. `beside` are the voice's events
// before and after the system: a slide from the one comes in from the
// system's left edge, and one to the other goes out to its right.
export function drawSlides(
  ctx: RenderContext,
  played: SungOver[],
  beside: { before: Event | undefined; after: Event | undefined },
  neck: Neck,
  edges: Edges,
): void {
  const events = [beside.before, ...played.map(({ event }) => event)]
  events.forEach((event, at) => {
    // The event at a place of `events` is drawn at the one before it.
    const [from, to] = [played[at - 1], played[at]]
    const next = to?.event ?? beside.after
    if (!event || !next) return
    for (const pair of legatoPairs(event, next, neck)) {
      if (pair.legato !== 'slide') continue
      const start = from && headAt(from, pair.from)
      const end = to && headAt(to, pair.to)
      const rise = pair.frets.to > pair.frets.from ? OPEN_END : -OPEN_END
      if (start && end) {
        const line = {
          from: { x: start.right + LINE_GAP, y: start.y },
          to: { x: end.left - LINE_GAP, y: end.y },
        }
        if (line.to.x > line.from.x) drawLine(ctx, line.from, line.to, false)
      } else if (start) {
        const right = { x: edges.right, y: start.y - rise }
        drawLine(ctx, { x: start.right + LINE_GAP, y: start.y }, right, false)
      } else if (end) {
        const left = { x: edges.left, y: end.y + rise }
        drawLine(ctx, left, { x: end.left - LINE_GAP, y: end.y }, false)
      }
    }
  })
}

// The height of a head or a fret, and how far its event reaches on either
// side of it.
export type Head = { y: number; left: number; right: number }

// A head of a drawn event, by its note's place in the event: its height, and
// how far the event reaches on either side of it.
function headAt({ event, note }: SungOver, place: number): Head | undefined {
  const y = note?.getYs()[headIndexes(event)[place] ?? 0]
  if (!note || y === undefined) return undefined
  return { y, left: note.getTieLeftX(), right: note.getTieRightX() }
}
