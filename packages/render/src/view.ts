// The drawn score: a column of systems, each its own SVG, kept in step
// with the score by redrawing only the systems whose measures changed,
// and only once they are near the screen.

import type { Cursor, EventRef, MeasureRef, Score } from '@gakufu/core'
import { eventStarts, measureTicks } from '@gakufu/core'
import { Renderer, VexFlow } from 'vexflow/bravura'
import { breakLines, justify } from './breakLines.ts'
import {
  drawSystem,
  measureWidth,
  planSystem,
  staffSlots,
  SYSTEM_INDENT,
  systemStartWidth,
  type MeasureGeometry,
  type StaffGeometry,
  type SystemGeometry,
  type SystemPlan,
} from './system.ts'

// A rectangle in the view's own coordinates, from its top left corner.
export type Box = { left: number; top: number; width: number; height: number }

// Where a pointer is on the score.
export type Hit = MeasureRef & {
  // The event of each voice nearest the pointer, if the voice has any.
  events: (number | undefined)[]
  // How far below the staff's top line, in half spaces.
  staffLine: number
}

type System = {
  element: HTMLDivElement
  plan: SystemPlan
  // What the drawing was made from: redrawn when any of it changes.
  drawnFrom: unknown[] | undefined
  inputs: unknown[]
  geometry: SystemGeometry | undefined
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

export class ScoreView {
  private readonly root: HTMLElement
  private score: Score | undefined
  private scale = 1
  private systems: System[] = []
  // Each measure's width, kept while the measure's notes are the same
  // objects.
  private widths: { inputs: unknown[]; width: number }[] = []
  private readonly observer: IntersectionObserver

  // `onDrawn` is called after systems are drawn as they come near the
  // screen, so whatever is laid over them can be placed.
  constructor(root: HTMLElement, onDrawn: () => void) {
    this.root = root
    this.observer = new IntersectionObserver(
      (entries) => {
        let drew = false
        for (const entry of entries) {
          if (!entry.isIntersecting) continue
          const system = this.systems.find((s) => s.element === entry.target)
          if (system && !sameInputs(system.drawnFrom, system.inputs)) {
            this.draw(system)
            drew = true
          }
        }
        if (drew) onDrawn()
      },
      { rootMargin: '600px 0px' },
    )
  }

  // Everything that decides how measure `index` is drawn: its notes on
  // every staff, what the parts share about it, and its neighbours'
  // signatures, clefs, and endings.
  private measureInputs(score: Score, index: number): unknown[] {
    const inputs: unknown[] = [
      score.measures[index],
      score.measures[index - 1],
      score.measures[index + 1]?.ending,
      score.measures.length === index + 1,
    ]
    for (const part of score.parts) {
      inputs.push(part.showTab, part.tuning, part.capo)
      for (const staff of part.staves) {
        inputs.push(staff.measures[index], staff.measures[index - 1]?.clef)
      }
    }
    return inputs
  }

  // Shows a score at a width in CSS pixels, drawn at a scale.
  update(score: Score, width: number, scale: number): void {
    this.score = score
    this.scale = scale
    const lineWidth = width / scale - SYSTEM_INDENT - 2
    this.widths = score.measures.map((_, index) => {
      const inputs = this.measureInputs(score, index)
      const kept = this.widths[index]
      if (kept && sameInputs(kept.inputs, inputs)) return kept
      return { inputs, width: measureWidth(score, index) }
    })
    const widths = this.widths.map((entry) => entry.width)
    const lineStart = systemStartWidth(score, 0)
    const lines = breakLines(widths, lineWidth, lineStart)
    const systems = lines.map((line, n) => {
      const own = widths.slice(line.first, line.first + line.count)
      const plan = planSystem(
        score,
        line.first,
        justify(own, lineWidth, lineStart, n === lines.length - 1),
      )
      const inputs = [
        width,
        scale,
        line.first,
        line.count,
        // A tie or slur may come in from the measure before the system.
        ...this.measureInputs(score, line.first - 1).slice(4),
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
        inputs,
        drawnFrom: kept?.drawnFrom,
        geometry: kept?.geometry,
      }
    })
    for (const stale of this.systems.slice(systems.length)) {
      this.observer.unobserve(stale.element)
      stale.element.remove()
    }
    this.systems = systems
    for (const system of systems) {
      // A system that was drawn is on or near the screen: keep it right.
      if (system.drawnFrom && !sameInputs(system.drawnFrom, system.inputs)) {
        this.draw(system)
      }
    }
  }

  private addSystemElement(): HTMLDivElement {
    const element = document.createElement('div')
    element.className = 'system'
    this.root.append(element)
    this.observer.observe(element)
    return element
  }

  private draw(system: System): void {
    if (!this.score || sameInputs(system.drawnFrom, system.inputs)) return
    const width = this.root.clientWidth
    system.element.replaceChildren()
    const renderer = new Renderer(system.element, Renderer.Backends.SVG)
    renderer.resize(width, system.plan.height * this.scale)
    const ctx = renderer.getContext()
    ctx.scale(this.scale, this.scale)
    system.geometry = drawSystem(ctx, this.score, system.plan)
    system.drawnFrom = system.inputs
  }

  // Draws every system, for printing.
  drawAll(): void {
    for (const system of this.systems) this.draw(system)
  }

  private systemOf(measure: number): System | undefined {
    return this.systems.find(
      (system) =>
        measure >= system.plan.first &&
        measure < system.plan.first + system.plan.widths.length,
    )
  }

  // The drawn staff of a measure. A system that is not drawn yet is
  // drawn for it, unless `onlyIfDrawn` says to leave it.
  private staffAt(
    ref: MeasureRef,
    onlyIfDrawn = false,
  ):
    | { system: System; measure: MeasureGeometry; staff: StaffGeometry }
    | undefined {
    if (!this.score) return undefined
    const system = this.systemOf(ref.measure)
    if (!system) return undefined
    if (!onlyIfDrawn) this.draw(system)
    const slot = staffSlots(this.score).findIndex(
      (s) => s.part === ref.part && s.staff === ref.staff,
    )
    const measure = system.geometry?.measures.find(
      (m) => m.measure === ref.measure,
    )
    const staff = measure?.staves[slot]
    return measure && staff ? { system, measure, staff } : undefined
  }

  private toView(system: System, x: number, y: number) {
    return {
      x: x * this.scale + system.element.offsetLeft,
      y: y * this.scale + system.element.offsetTop,
    }
  }

  // The box around an event's note, for showing it selected. With
  // `onlyIfDrawn`, an event whose system is still off screen has none.
  eventBox(ref: EventRef, onlyIfDrawn = false): Box | undefined {
    const found = this.staffAt(ref, onlyIfDrawn)
    const event = found?.staff.voices[ref.voice]?.[ref.event]
    if (!found || !event) return undefined
    const corner = this.toView(found.system, event.left, event.top)
    return {
      left: corner.x,
      top: corner.y,
      width: (event.right - event.left) * this.scale,
      height: (event.bottom - event.top) * this.scale,
    }
  }

  // The box of the staff at a cursor: a thin column where the next note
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
    const corner = this.toView(found.system, x, found.staff.top)
    return {
      left: corner.x,
      top: corner.y,
      width: 0,
      height: found.staff.spacing * 4 * this.scale,
    }
  }

  // The box of one measure across one staff.
  measureBox(ref: MeasureRef): Box | undefined {
    const found = this.staffAt(ref)
    if (!found) return undefined
    const corner = this.toView(
      found.system,
      found.measure.left,
      found.staff.top,
    )
    return {
      left: corner.x,
      top: corner.y,
      width: (found.measure.right - found.measure.left) * this.scale,
      height: found.staff.spacing * 4 * this.scale,
    }
  }

  // The y in the view of a place on a staff, counted in half spaces
  // below its top line.
  staffLineY(ref: MeasureRef, staffLine: number): number | undefined {
    const found = this.staffAt(ref)
    if (!found) return undefined
    const y = found.staff.top + (staffLine * found.staff.spacing) / 2
    return this.toView(found.system, 0, y).y
  }

  // What is under a point given in the view's own coordinates.
  hit(x: number, y: number): Hit | undefined {
    if (!this.score) return undefined
    const system = this.systems.find(
      (s) =>
        y >= s.element.offsetTop &&
        y < s.element.offsetTop + s.element.offsetHeight,
    )
    if (!system) return undefined
    this.draw(system)
    const localX = (x - system.element.offsetLeft) / this.scale
    const localY = (y - system.element.offsetTop) / this.scale
    const measures = system.geometry?.measures ?? []
    const measure =
      measures.find((m) => localX >= m.left && localX < m.right) ??
      (localX < (measures[0]?.left ?? 0) ? measures[0] : measures.at(-1))
    if (!measure) return undefined
    let nearest = 0
    measure.staves.forEach((staff, index) => {
      const middle = (s: StaffGeometry) => s.top + s.spacing * 2
      const best = measure.staves[nearest]
      if (
        best &&
        Math.abs(middle(staff) - localY) < Math.abs(middle(best) - localY)
      ) {
        nearest = index
      }
    })
    const staff = measure.staves[nearest]
    const slot = staffSlots(this.score)[nearest]
    if (!staff || !slot) return undefined
    return {
      part: slot.part,
      staff: slot.staff,
      measure: measure.measure,
      events: staff.voices.map((events) => {
        let best: number | undefined
        events.forEach((event, index) => {
          const current = best === undefined ? undefined : events[best]
          if (
            !current ||
            Math.abs(event.x - localX) < Math.abs(current.x - localX)
          ) {
            best = index
          }
        })
        return best
      }),
      staffLine: Math.round((localY - staff.top) / (staff.spacing / 2)),
    }
  }

  destroy(): void {
    this.observer.disconnect()
    this.root.replaceChildren()
  }
}
