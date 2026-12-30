// What is drawn from one note to another: ties and slurs.

import { isRest, legatoSlurs, type Event, type Part } from '@gakufu/core'
import {
  Curve,
  StaveTie,
  type BoundingBox,
  type CurveOptions,
  type RenderContext,
  type StaveNote,
} from 'vexflow/bravura'
import { headIndexes } from './staveNote.ts'
import { tiesFrom, type NotePlace } from './ties.ts'

export type Played = { event: Event; note: StaveNote | undefined }

// How far a slur's control points stand over its ends in VexFlow.
const SLUR_RISE = 10

function topOf(note: StaveNote): number {
  const { topY, baseY } = note.getStemExtents()
  return Math.min(topY, baseY, ...note.getYs())
}

// How high a slur has to rise over its ends to clear the notes between
// them.
function riseOver(notes: StaveNote[]): number {
  const [first, last] = [notes[0], notes.at(-1)]
  if (!first || !last) return SLUR_RISE
  const left = first.getTieRightX()
  const right = last.getTieLeftX()
  const rises = notes.slice(1, -1).map((note) => {
    const along = (note.getAbsoluteX() - left) / (right - left)
    const chord = topOf(first) + along * (topOf(last) - topOf(first))
    // A cubic curve rises this much of its control points' height there.
    const share = 3 * along * (1 - along)
    return (chord - topOf(note)) / Math.max(share, 0.3)
  })
  return Math.max(SLUR_RISE, ...rises.map((rise) => rise + SLUR_RISE))
}

// A slur lies along the heads when all its stems go one way, and over the
// notes when they are mixed. Gives back where it runs, as boxes along it.
function drawSlur(
  ctx: RenderContext,
  from: StaveNote | undefined,
  to: StaveNote | undefined,
  under: StaveNote[],
): BoundingBox[] {
  const directions = new Set(under.map((note) => note.getStemDirection()))
  const rise = riseOver(under)
  const options: CurveOptions =
    directions.size > 1
      ? // Down is the way a slur over the notes opens.
        {
          openingDirection: 'down',
          cps: [
            { x: 0, y: rise },
            { x: 0, y: rise },
          ],
        }
      : {}
  const curve = new Curve(from, to, options).setContext(ctx)
  ctx.openGroup('slur')
  curve.draw()
  ctx.closeGroup()
  return curve.getRouteParts()
}

// The slurs along one voice of one staff, across the system's measures. One
// that leaves or enters the system is drawn to its edge. Gives back where
// they run.
export function drawSlurs(ctx: RenderContext, played: Played[]): BoundingBox[] {
  const parts: BoundingBox[] = []
  let from: StaveNote | undefined
  // The notes since the slur started, or since the system did.
  let under: StaveNote[] = []
  for (const { event, note } of played) {
    if (!note) continue
    if (!isRest(event)) under.push(note)
    if (event.slurEnd) {
      parts.push(...drawSlur(ctx, from, note, under))
      from = undefined
    }
    if (event.slurStart) {
      from = note
      under = [note]
    }
  }
  if (from) parts.push(...drawSlur(ctx, from, undefined, under))
  return parts
}

// The slurs over a guitar's hammer-ons, pull-offs, and slides along one voice
// of one staff, as classical print has them: one over each group of notes that
// lead from one to the next. `leadsIn` says that the note before the system
// leads into it. Gives back where they run.
export function drawLegatoSlurs(
  ctx: RenderContext,
  played: Played[],
  leadsIn: boolean,
): BoundingBox[] {
  const events = played.map(({ event }) => event)
  return legatoSlurs(events, leadsIn).flatMap(({ from, to }) => {
    const under = played
      .slice(Math.max(0, from), to + 1)
      .flatMap(({ note }) => note ?? [])
    return under.length > 0
      ? drawSlur(ctx, played[from]?.note, played[to]?.note, under)
      : []
  })
}

// The ties of one part across a system that starts at measure `first`.
// `notes` holds the drawn notes of each of its measures: each staff, each
// voice, each event. A tie that leaves or enters the system is drawn to its
// edge. Gives back where they run.
export function drawTies(
  ctx: RenderContext,
  part: Part,
  first: number,
  notes: StaveNote[][][][],
): BoundingBox[] {
  const parts: BoundingBox[] = []
  // The drawn note at a place, and which of its heads the place is.
  const headAt = (offset: number, place: NotePlace | undefined) => {
    if (!place) return undefined
    const { staff, voice, event } = place
    const note = notes[offset]?.[staff]?.[voice]?.[event]
    const written =
      part.staves[staff]?.measures[first + offset]?.voices[voice]?.events[event]
    if (!note || !written) return undefined
    return { note, head: headIndexes(written)[place.note] ?? 0 }
  }
  for (let offset = -1; offset < notes.length; offset += 1) {
    for (const { from, to } of tiesFrom(part, first + offset)) {
      const start = headAt(offset, from)
      const end = headAt(offset + (to?.isInNext ? 1 : 0), to)
      const leaves = start && !end && offset === notes.length - 1
      if (!end && !leaves) continue
      const tie = new StaveTie({
        firstNote: start?.note ?? null,
        lastNote: end?.note ?? null,
        firstIndexes: [start?.head ?? end?.head ?? 0],
        lastIndexes: [end?.head ?? start?.head ?? 0],
      }).setContext(ctx)
      tie.draw()
      parts.push(...tie.getRouteParts())
    }
  }
  return parts
}
