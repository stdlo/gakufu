// Where things are on the drawn score, for whatever is laid over it or
// pointed at on it. The drawing itself is the column's.

import type { Cursor, EventRef, MeasureRef, Score } from '@gakufu/core'
import { eventStarts, measureTicks } from '@gakufu/core'
import { Column, type Look, type System, type Writing } from './column.ts'
import type {
  EventGeometry,
  MeasureGeometry,
  StaffGeometry,
  WrittenKind,
} from './geometry.ts'
import { staffSlots } from './staff.ts'

export type { Look, Writing }

// A rectangle in the view's own coordinates, from its top left corner.
export type Box = { left: number; top: number; width: number; height: number }

// A line of the score, from its top to its bottom in the view's own
// coordinates, and its first measure.
export type Line = { top: number; bottom: number; first: number }

// Where a pointer is on the score.
export type Hit = MeasureRef & {
  // For each voice of the staff, its event nearest the pointer and how
  // far from the pointer that is; nothing for a voice with no events.
  events: ({ event: number; distance: number } | undefined)[]
  // How far below the staff's top line, in half spaces.
  staffLine: number
}

// What is written at an event and a pointer is on or near, and how far from
// it the pointer is, in the view's own coordinates.
export type Written = {
  kind: WrittenKind
  verse?: number
  ref: EventRef
  // Which of the event's notes a finger is for.
  note?: number
  distance: number
}

// The faces the music is measured and drawn with.
const FONTS = ['16px Bravura', '16px Academico', 'bold 16px Academico']

// Resolves once the music and text fonts are ready to measure with. They
// are inside the script: VexFlow's Bravura entry chooses them and starts
// loading them from there as it is imported, so nothing is fetched. These
// alone are waited for: another font of the page may be slow, or never
// come. VexFlow's code still holds the address of the site its other
// entries fetch fonts from, cdn.jsdelivr.net, in a function nothing here
// calls. The test that the built app draws with every other host refused,
// and asks none for anything, is what keeps it so.
export async function loadFonts(): Promise<void> {
  await Promise.all(FONTS.map((font) => document.fonts.load(font)))
}

function distanceTo(event: EventGeometry, x: number, y: number): number {
  const above = Math.max(event.top - y, 0)
  const below = Math.max(y - event.bottom, 0)
  return Math.hypot(event.x - x, above + below)
}

export class ScoreView {
  private readonly column: Column
  private score: Score | undefined

  // `scroller` is the element the score scrolls in. `onPlaced` is called
  // after systems are drawn as they come near the screen, or moved as the
  // lines over them are laid out, so whatever is laid over them can be
  // placed.
  constructor(root: HTMLElement, scroller: HTMLElement, onPlaced: () => void) {
    this.column = new Column(root, scroller, onPlaced)
  }

  // Shows a score at a width in CSS pixels. While notes are written, `writing`
  // says where, and what is written there stays where it is on the page.
  update(score: Score, width: number, look: Look, writing?: Writing): void {
    this.score = score
    this.column.update(score, width, look, writing)
  }

  // Lays the whole score out and draws every system, for printing.
  drawAll(): void {
    this.column.drawAll()
  }

  // The lines of the score laid out so far, each from its top to its bottom
  // in the view's coordinates, with its first measure.
  lines(): Line[] {
    return this.column.lines()
  }

  // Lays out the lines on the screen and within a screen of it either way,
  // where they are not, so that where a turn of the page goes can be read
  // from `lines`. Past those there is one more line, unless the score ends.
  layOutAroundScreen(): void {
    this.column.layOutAroundScreen()
  }

  // The line a measure is on, laid out now where it was not.
  lineWith(measure: number): Line | undefined {
    const system = this.column.drawnWith(measure, false)
    return (
      system &&
      this.lines().find(({ first }) => first === system.plan.line.first)
    )
  }

  // Draws the lines between two heights of the view that are not drawn yet,
  // so that a page turned to at once is not blank until the observer has
  // seen it.
  drawBetween(top: number, bottom: number): void {
    this.column.drawBetween(top, bottom)
  }

  // The drawn staff of a measure. Its system is laid out and drawn for it
  // where it is not, unless `onlyIfDrawn` says to leave it.
  private staffAt(
    ref: MeasureRef,
    onlyIfDrawn = false,
  ):
    | { system: System; measure: MeasureGeometry; staff: StaffGeometry }
    | undefined {
    if (!this.score) return undefined
    const system = this.column.drawnWith(ref.measure, onlyIfDrawn)
    if (!system) return undefined
    const slot = staffSlots(this.score).findIndex(
      (s) => s.part === ref.part && s.staff === ref.staff,
    )
    const measure = system.geometry?.measures.find(
      (m) => m.measure === ref.measure,
    )
    const staff = measure?.staves[slot]
    return measure && staff ? { system, measure, staff } : undefined
  }

  // A rectangle of a system's drawing, in the view's coordinates.
  private box(
    system: System,
    left: number,
    top: number,
    width: number,
    height: number,
  ): Box {
    const { scale } = this.column
    return {
      left: left * scale + system.element.offsetLeft,
      top: top * scale + system.element.offsetTop,
      width: width * scale,
      height: height * scale,
    }
  }

  // The box around an event's note, for showing it selected. With
  // `onlyIfDrawn`, an event whose system is not drawn has none.
  eventBox(ref: EventRef, onlyIfDrawn = false): Box | undefined {
    const found = this.staffAt(ref, onlyIfDrawn)
    const event = found?.staff.voices[ref.voice]?.[ref.event]
    if (!found || !event) return undefined
    return this.box(
      found.system,
      event.left,
      event.top,
      event.right - event.left,
      event.bottom - event.top,
    )
  }

  // The place of a cursor: a column with no width where the next note
  // goes, as tall as the staff. With `onlyIfDrawn`, a cursor whose system
  // is not drawn has none.
  cursorBox(cursor: Cursor, onlyIfDrawn = false): Box | undefined {
    const found = this.staffAt(cursor, onlyIfDrawn)
    const voice =
      this.score?.parts[cursor.part]?.staves[cursor.staff]?.measures[
        cursor.measure
      ]?.voices[cursor.voice]
    const meta = this.score?.measures[cursor.measure]
    if (!found || !meta) return undefined
    const starts = voice ? eventStarts(voice) : [0]
    const at = starts.slice(0, -1).indexOf(cursor.tick)
    const drawn = found.staff.voices[cursor.voice]?.[at]
    const whole = Math.max(measureTicks(meta.time), starts.at(-1) ?? 0)
    const { noteStart, noteEnd } = found.measure
    const x =
      drawn?.x ??
      noteStart + (Math.min(cursor.tick, whole) / whole) * (noteEnd - noteStart)
    return this.box(
      found.system,
      x,
      found.staff.top,
      0,
      found.staff.spacing * 4,
    )
  }

  // Where the sound is: at the cursor, from the top line of the first staff
  // to the last line of the last, with its tablature.
  soundBox(cursor: Cursor): Box | undefined {
    const found = this.staffAt(cursor)
    const place = this.cursorBox(cursor)
    if (!found || !place) return undefined
    const { staves } = found.measure
    const top = Math.min(...staves.map((staff) => staff.top))
    const bottom = Math.max(...staves.map((staff) => staff.bottom))
    const { top: from, height } = this.box(
      found.system,
      0,
      top,
      0,
      bottom - top,
    )
    return { ...place, top: from, height }
  }

  // The box of one measure across one staff. With `onlyIfDrawn`, a
  // measure whose system is not drawn has none.
  measureBox(ref: MeasureRef, onlyIfDrawn = false): Box | undefined {
    const found = this.staffAt(ref, onlyIfDrawn)
    if (!found) return undefined
    return this.box(
      found.system,
      found.measure.left,
      found.staff.top,
      found.measure.right - found.measure.left,
      found.staff.spacing * 4,
    )
  }

  // Where a mark that stands over a measure starts: at its barline, or in
  // the first measure of a line at its notes, past the measure's number and
  // the clef, which stand over the staff there.
  markLeft(ref: MeasureRef): number | undefined {
    const found = this.staffAt(ref)
    if (!found) return undefined
    const { system, measure } = found
    const isFirst = system.geometry?.measures[0] === measure
    const left = isFirst ? measure.noteStart : measure.left
    return this.box(system, left, 0, 0, 0).left
  }

  // The y in the view of a place on a staff, counted in half spaces
  // below its top line.
  staffLineY(ref: MeasureRef, staffLine: number): number | undefined {
    const found = this.staffAt(ref)
    if (!found) return undefined
    const y = found.staff.top + (staffLine * found.staff.spacing) / 2
    return y * this.column.scale + found.system.element.offsetTop
  }

  // What is under a point given in the view's own coordinates.
  hit(x: number, y: number): Hit | undefined {
    if (!this.score) return undefined
    const system = this.column.drawnAt(y)
    if (!system) return undefined
    const localX = (x - system.element.offsetLeft) / this.column.scale
    const localY = (y - system.element.offsetTop) / this.column.scale
    const measures = system.geometry?.measures ?? []
    const measure =
      measures.find((m) => localX >= m.left && localX < m.right) ??
      (localX < (measures[0]?.left ?? 0) ? measures[0] : measures.at(-1))
    if (!measure) return undefined
    const offCentre = (staff: StaffGeometry) =>
      Math.abs(staff.top + staff.spacing * 2 - localY)
    const staff = measure.staves.toSorted(
      (a, b) => offCentre(a) - offCentre(b),
    )[0]
    const slot = staff && staffSlots(this.score)[measure.staves.indexOf(staff)]
    if (!staff || !slot) return undefined
    return {
      part: slot.part,
      staff: slot.staff,
      measure: measure.measure,
      events: staff.voices.map((events) => {
        const nearest = events
          .map((event, index) => ({
            event: index,
            distance: distanceTo(event, localX, localY),
          }))
          .toSorted((a, b) => a.distance - b.distance)[0]
        return nearest
      }),
      staffLine: Math.round((localY - staff.top) / (staff.spacing / 2)),
    }
  }

  // The word, chord symbol, or finger nearest to a point given in the view's
  // own coordinates.
  written(x: number, y: number): Written | undefined {
    const { score } = this
    const system = score && this.column.drawnAt(y)
    if (!system) return undefined
    const slots = staffSlots(score)
    return (system.geometry?.measures ?? [])
      .flatMap(({ measure, staves }) =>
        staves.flatMap((staff, index) => {
          const slot = slots[index]
          return staff.texts.flatMap((text) => {
            if (!slot) return []
            const { box, voice, event, kind, verse, note } = text
            const { left, top, width, height } = this.box(
              system,
              ...([box.x, box.y, box.w, box.h] as const),
            )
            const across = Math.max(left - x, x - left - width, 0)
            const along = Math.max(top - y, y - top - height, 0)
            return {
              kind,
              ...(verse !== undefined && { verse }),
              ...(note !== undefined && { note }),
              ref: {
                part: slot.part,
                staff: slot.staff,
                measure,
                voice,
                event,
              },
              distance: Math.hypot(across, along),
            }
          })
        }),
      )
      .toSorted((a, b) => a.distance - b.distance)[0]
  }

  destroy(): void {
    this.column.destroy()
  }
}
