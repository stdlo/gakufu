// The drawn score: a column of systems, each its own SVG, kept in step
// with the score by redrawing only the systems whose measures changed,
// and only while they are near the screen.

import type { Cursor, EventRef, MeasureRef, Score } from '@gakufu/core'
import {
  eventStarts,
  measureNumbers,
  measureTicks,
  pickupAfter,
} from '@gakufu/core'
import { Renderer, VexFlow } from 'vexflow/bravura'
import { breakLines, justify } from './breakLines.ts'
import type {
  EventGeometry,
  MeasureGeometry,
  StaffGeometry,
  SystemGeometry,
} from './geometry.ts'
import { systemStartWidth, warningWidth } from './stave.ts'
import {
  drawSystem,
  measureWidth,
  planSystem,
  SYSTEM_INDENT,
  type SystemPlan,
} from './system.ts'
import { staffSlots } from './staff.ts'

// How the score is drawn, as the owner has set it.
export type Look = {
  // 1 is the plain size; 1.2 draws everything a fifth larger.
  scale: number
  measureNumbers: boolean
  // The small 8 on a guitar's and a soprano recorder's clef.
  octaveMarks: boolean
}

// A rectangle in the view's own coordinates, from its top left corner.
export type Box = { left: number; top: number; width: number; height: number }

// Where a pointer is on the score.
export type Hit = MeasureRef & {
  // For each voice of the staff, its event nearest the pointer and how
  // far from the pointer that is; nothing for a voice with no events.
  events: ({ event: number; distance: number } | undefined)[]
  // How far below the staff's top line, in half spaces.
  staffLine: number
}

type System = {
  element: HTMLDivElement
  plan: SystemPlan
  // The number printed at its start, if one is.
  number: number | undefined
  // What decides the drawing, and what the drawing on screen was made
  // from: the system is redrawn when the two differ.
  inputs: unknown[]
  drawnFrom: unknown[] | undefined
  geometry: SystemGeometry | undefined
  // On or near the screen, as the observer last said.
  near: boolean
}

const FONTS = ['Bravura', 'Academico']

// Resolves once the music and text fonts are ready to measure with.
export async function loadFonts(): Promise<void> {
  await VexFlow.loadFonts(...FONTS)
  VexFlow.setFonts(...FONTS)
  await document.fonts.ready
}

function sameInputs(a: unknown[] | undefined, b: unknown[]): boolean {
  return (
    a !== undefined &&
    a.length === b.length &&
    a.every((value, index) => value === b[index])
  )
}

function distanceTo(event: EventGeometry, x: number, y: number): number {
  const above = Math.max(event.top - y, 0)
  const below = Math.max(y - event.bottom, 0)
  return Math.hypot(event.x - x, above + below)
}

export class ScoreView {
  private readonly root: HTMLElement
  private score: Score | undefined
  private systems: System[] = []
  private width = 0
  private look: Look = { scale: 1, measureNumbers: true, octaveMarks: true }
  // Each measure's width, kept while everything that decides it is the
  // same objects. It is kept under the measure's own notes, so measures
  // that only moved along the score keep theirs.
  private widths = new WeakMap<object, { inputs: unknown[]; width: number }>()
  private startWidths = new Map<number, number>()
  private warningWidths = new Map<string, number>()
  private readonly observer: IntersectionObserver

  // `scroller` is the element the score scrolls in. `onDrawn` is called
  // after systems are drawn as they come near the screen, so whatever is
  // laid over them can be placed.
  constructor(root: HTMLElement, scroller: HTMLElement, onDrawn: () => void) {
    this.root = root
    this.observer = new IntersectionObserver(
      (entries) => {
        let drew = false
        for (const entry of entries) {
          const system = this.systems.find((s) => s.element === entry.target)
          if (!system) continue
          system.near = entry.isIntersecting
          if (system.near && this.draw(system)) drew = true
        }
        if (drew) onDrawn()
      },
      { root: scroller, rootMargin: '600px 0px' },
    )
  }

  // Everything that decides how measure `index` is drawn: its notes on
  // every staff, what the parts share about it, and its neighbours'
  // signatures, clefs, and endings.
  private measureInputs(score: Score, index: number): unknown[] {
    const inputs: unknown[] = [
      score.measures[index],
      score.measures[index - 1],
      score.measures[index + 1],
      score.measures.length === index + 1,
      pickupAfter(score, index),
    ]
    for (const part of score.parts) {
      inputs.push(
        part.showTab,
        part.tuning,
        part.capo,
        part.showFingerings,
        part.showNoteNames,
        part.recorder,
      )
      for (const staff of part.staves) {
        // A tie comes in from the measure before, and an accidental there is
        // recalled in this one.
        inputs.push(
          staff.measures[index],
          staff.measures[index - 1],
          staff.measures[index + 1]?.clef,
        )
      }
    }
    return inputs
  }

  private widthOf(score: Score, index: number): number {
    const inputs = this.measureInputs(score, index)
    const notes = score.parts[0]?.staves[0]?.measures[index]
    const kept = notes && this.widths.get(notes)
    if (kept && sameInputs(kept.inputs, inputs)) return kept.width
    const width = measureWidth(score, index)
    if (notes) this.widths.set(notes, { inputs, width })
    return width
  }

  // What a system that starts at a measure puts before it, which depends
  // on how many sharps or flats its key has.
  private startWidth(score: Score, first: number): number {
    const key = score.measures[first]?.key ?? { fifths: 0, mode: 'major' }
    const kept = this.startWidths.get(key.fifths)
    if (kept !== undefined) return kept
    const width = systemStartWidth(key)
    this.startWidths.set(key.fifths, width)
    return width
  }

  // What a line that ends before measure `next` puts after its last one,
  // which depends on the keys and times on either side.
  private warningWidth(score: Score, next: number): number {
    const before = score.measures[next - 1]
    const after = score.measures[next]
    if (!before || !after) return 0
    const change = [before, after]
      .map(({ key, time }) => `${key.fifths} ${time.beats}/${time.beatType}`)
      .join()
    const kept = this.warningWidths.get(change)
    if (kept !== undefined) return kept
    const width = warningWidth(score, next)
    this.warningWidths.set(change, width)
    return width
  }

  // Shows a score at a width in CSS pixels.
  update(score: Score, width: number, look: Look): void {
    this.score = score
    const { scale } = look
    const lineWidth = width / scale - SYSTEM_INDENT - 2
    const widths = score.measures.map((_, index) => this.widthOf(score, index))
    // At the same width, lines that still fit stay as they are.
    const keep =
      width === this.width && scale === this.look.scale
        ? this.systems.map(({ plan }) => plan.line)
        : []
    this.width = width
    this.look = look
    const lines = breakLines(
      widths,
      lineWidth,
      (first, count) =>
        this.startWidth(score, first) + this.warningWidth(score, first + count),
      keep,
    )
    const numbers = measureNumbers(score.measures)
    const systems = lines.map((line, n) => {
      const isPickup = score.measures[line.first]?.pickup
      const number =
        look.measureNumbers && line.first > 0 && !isPickup
          ? numbers[line.first]
          : undefined
      const own = widths.slice(line.first, line.first + line.count)
      const warning = this.warningWidth(score, line.first + line.count)
      const plan = planSystem(
        score,
        line.first,
        justify(
          own,
          lineWidth - warning,
          this.startWidth(score, line.first),
          n === lines.length - 1,
        ),
        warning,
      )
      const inputs = [
        width,
        scale,
        number,
        plan.heldVerses.flat().join('|'),
        look.octaveMarks,
        line.first,
        line.count,
        n === lines.length - 1,
        ...own.flatMap((_, offset) =>
          this.measureInputs(score, line.first + offset),
        ),
      ]
      const kept = this.systems[n]
      const element = kept?.element ?? this.addSystemElement()
      element.style.height = `${plan.height * scale}px`
      return {
        element,
        plan,
        number,
        inputs,
        drawnFrom: kept?.drawnFrom,
        geometry: kept?.geometry,
        near: kept?.near ?? false,
      }
    })
    for (const stale of this.systems.slice(systems.length)) {
      this.observer.unobserve(stale.element)
      stale.element.remove()
    }
    this.systems = systems
    // A system away from the screen keeps its old drawing until it comes
    // near, however many systems an edit reflows.
    for (const system of systems) {
      if (system.near) this.draw(system)
    }
  }

  private addSystemElement(): HTMLDivElement {
    const element = document.createElement('div')
    element.className = 'system'
    this.root.append(element)
    this.observer.observe(element)
    return element
  }

  // Draws a system unless its drawing is already up to date, and says
  // whether it drew.
  private draw(system: System): boolean {
    if (!this.score || sameInputs(system.drawnFrom, system.inputs)) return false
    system.element.replaceChildren()
    const renderer = new Renderer(system.element, Renderer.Backends.SVG)
    const { scale } = this.look
    renderer.resize(this.root.clientWidth, system.plan.height * scale)
    const context = renderer.getContext()
    context.scale(scale, scale)
    system.geometry = drawSystem(context, this.score, system.plan, {
      number: system.number,
      octaveMarks: this.look.octaveMarks,
    })
    system.drawnFrom = system.inputs
    return true
  }

  // Draws every system, for printing.
  drawAll(): void {
    for (const system of this.systems) this.draw(system)
  }

  // The drawn staff of a measure. A system whose drawing is out of date
  // is drawn for it, unless `onlyIfDrawn` says to leave it.
  private staffAt(
    ref: MeasureRef,
    onlyIfDrawn = false,
  ):
    | { system: System; measure: MeasureGeometry; staff: StaffGeometry }
    | undefined {
    if (!this.score) return undefined
    const system = this.systems.find(
      ({ plan }) =>
        ref.measure >= plan.first &&
        ref.measure < plan.first + plan.widths.length,
    )
    if (!system) return undefined
    if (onlyIfDrawn && !sameInputs(system.drawnFrom, system.inputs)) {
      return undefined
    }
    this.draw(system)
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
    const { scale } = this.look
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
  // goes, as tall as the staff.
  cursorBox(cursor: Cursor): Box | undefined {
    const found = this.staffAt(cursor)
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

  // The y in the view of a place on a staff, counted in half spaces
  // below its top line.
  staffLineY(ref: MeasureRef, staffLine: number): number | undefined {
    const found = this.staffAt(ref)
    if (!found) return undefined
    const y = found.staff.top + (staffLine * found.staff.spacing) / 2
    return y * this.look.scale + found.system.element.offsetTop
  }

  // What is under a point given in the view's own coordinates.
  hit(x: number, y: number): Hit | undefined {
    if (!this.score) return undefined
    const system = this.systems.find(
      ({ element }) =>
        y >= element.offsetTop && y < element.offsetTop + element.offsetHeight,
    )
    if (!system) return undefined
    this.draw(system)
    const localX = (x - system.element.offsetLeft) / this.look.scale
    const localY = (y - system.element.offsetTop) / this.look.scale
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

  destroy(): void {
    this.observer.disconnect()
    this.root.replaceChildren()
  }
}
