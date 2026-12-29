// The column of systems a score is drawn as, each its own SVG, kept in
// step with the score by redrawing only the systems whose measures
// changed, and only while they are near the screen: one far from it has
// its height and no drawing. A long score is not
// laid out whole before any of it is shown: the lines near the screen come
// first, and the others when the page has nothing else to do.

import type { Score } from '@gakufu/core'
import { Renderer } from 'vexflow/bravura'
import { fillLine } from './breakLines.ts'
import {
  endOf,
  fits,
  holds,
  keptSystem,
  lineWidth,
  startOf,
  systemFor,
  type Look,
  type Shape,
  type System,
} from './columnLine.ts'
import { Measures, sameInputs } from './measures.ts'
import { drawSystem } from './system.ts'

export type { Look, System }

// How far past the screen systems are laid out and drawn, in CSS pixels.
const NEAR = 600
// How long one turn of laying out in the page's idle time goes on starting
// lines, in milliseconds: short enough to fit between two frames. It ends
// with the line it is on, and only where the new lines meet those from
// before, which in a score of 1,000 measures took a turn to 14 ms at most.
const TURN_MS = 8
// How many systems before the first one near the screen, and after the
// last, keep their drawing: enough that scrolling a little way back and
// forth draws nothing again.
const KEPT_DRAWN = 8

// Runs something when the page next has nothing to do, with how many
// milliseconds it may take, and returns what calls that off. A browser
// that can't say when it is idle runs it after a moment.
function whenIdle(run: (milliseconds: number) => void): () => void {
  if ('requestIdleCallback' in window) {
    const request = requestIdleCallback((deadline) =>
      run(Math.min(deadline.timeRemaining(), TURN_MS)),
    )
    return () => cancelIdleCallback(request)
  }
  const timer = setTimeout(() => run(TURN_MS), 1)
  return () => clearTimeout(timer)
}

// A line of the column as the page is held by it: its first measure, and
// how far down the column it starts, in CSS pixels.
type Held = { measure: number; top: number }

// Where the page is over the column: how far down it the screen starts
// and, with the margin systems are drawn in, ends, and the line the page
// is held by.
type Place = { edge: number; reach: number; held: Held | undefined }

// How far down some systems the one with a measure starts, in CSS pixels,
// or undefined where none has it.
function topIn(systems: System[], measure: number): number | undefined {
  let top = 0
  for (const system of systems) {
    if (holds(system, measure)) return top
    top += system.height
  }
  return undefined
}

export class Column {
  private readonly root: HTMLElement
  private readonly scroller: HTMLElement
  private readonly onPlaced: () => void
  private measures: Measures | undefined
  // The lines laid out so far, from the first measure on. Those of a long
  // score may not reach its end yet.
  private systems: System[] = []
  private shape: Shape = {
    width: 0,
    look: { scale: 1, measureNumbers: true, octaveMarks: true },
  }
  private readonly observer: IntersectionObserver
  // Calls off the turn of laying out that waits for the page to be idle.
  private cancelTurn: (() => void) | undefined
  // The part of a pixel the page has still to be scrolled by.
  private owed = 0
  private isTelling = false

  // `scroller` is the element the score scrolls in. `onPlaced` is called
  // after systems are drawn as they come near the screen, or moved as the
  // lines over them are laid out, so whatever is laid over them can be
  // placed.
  constructor(root: HTMLElement, scroller: HTMLElement, onPlaced: () => void) {
    this.root = root
    this.scroller = scroller
    this.onPlaced = onPlaced
    // The column keeps the page in its place when lines over the screen
    // change. A browser that does so too would move it twice.
    scroller.style.overflowAnchor = 'none'
    this.observer = new IntersectionObserver(
      (entries) => {
        let drew = false
        for (const entry of entries) {
          const index = this.systems.findIndex(
            ({ element }) => element === entry.target,
          )
          const system = this.systems[index]
          if (!system) continue
          system.near = entry.isIntersecting
          if (!system.near) continue
          if (!system.isChecked) this.check(index, () => true)
          else if (this.draw(system)) drew = true
        }
        this.dropFarDrawings()
        if (drew) this.tellPlaced()
      },
      { root: scroller, rootMargin: `${NEAR}px 0px` },
    )
  }

  // How many measures a line from before keeps if they still fit, or
  // undefined when it is filled afresh: where the score now ends before
  // the line did, and where the score's last line is no longer its last,
  // since measures were added after it.
  private countToKeep(old: System, total: number): number | undefined {
    const isKept = old.isLast ? endOf(old) === total : endOf(old) <= total
    return isKept ? old.plan.line.count : undefined
  }

  // The system of a line, on the element of the system that was there
  // before, or on a new one.
  private systemFor(
    measures: Measures,
    line: { first: number; count: number },
    old: System | undefined,
  ): System {
    const element = old?.element ?? document.createElement('div')
    if (!old) {
      element.className = 'system'
      this.observer.observe(element)
    }
    return systemFor(measures, line, this.shape, old, element)
  }

  // How far down the systems the screen starts and ends.
  private screen(): { top: number; bottom: number } {
    const screen = this.scroller.getBoundingClientRect()
    const top = this.root.getBoundingClientRect().top
    return { top: screen.top - top, bottom: screen.bottom - top }
  }

  // Says of each system the observer has not told of yet whether it is
  // near the screen, from the heights of the systems over it. A line that
  // was broken anew on the screen would else be blank in the frame the
  // observer waits for.
  private findNear(): void {
    if (this.systems.every(({ near }) => near !== undefined)) return
    const { top, bottom } = this.screen()
    let y = 0
    for (const system of this.systems) {
      system.near ??= y + system.height > top - NEAR && y < bottom + NEAR
      y += system.height
    }
  }

  // Shows a score at a width in CSS pixels. The lines near the screen are
  // laid out at once. Of the others, those whose measures an edit left
  // alone are kept, which after an edit to a few notes is every line. A
  // line away from the screen that would have to be measured, broken, or
  // planned again waits for the page to be idle: one from before stays as
  // it was until then, and where there was none, or the page has another
  // width, the score ends under the screen for now.
  update(score: Score, width: number, look: Look): void {
    const old = this.systems
    // At the same width, lines that still fit stay as they are.
    const shape = { width, look }
    const keeps =
      width === this.shape.width && look.scale === this.shape.look.scale
    const room = lineWidth(shape)
    if (score !== this.measures?.score || room !== this.measures.lineWidth) {
      this.measures = new Measures(score, room, this.measures)
    }
    const { measures } = this
    this.shape = shape
    const total = measures.count
    const made: System[] = []
    let at = 0
    let first = 0
    let height = 0
    // Where the page is, read when the first line needs it, and how far
    // down the new lines the one it is held by starts.
    let place: Place | undefined
    let heldTop: number | undefined
    // Whether the lines made so far end before the screen will, once the
    // page is put back in its place. Until the line the page is held by is
    // made they do, however far down they reach: narrower lines put it
    // further down the page than it was.
    const endsShort = (): boolean => {
      place ??= this.place()
      const { held, reach } = place
      if (!held) return height < reach
      heldTop ??= topIn(made, held.measure)
      return heldTop === undefined || height < heldTop + reach - held.top
    }
    while (first < total) {
      while (startOf(old[at]) < first) at += 1
      const here = startOf(old[at]) === first ? old[at] : undefined
      const before = keeps && here ? this.countToKeep(here, total) : undefined
      if (here && before !== undefined && !here.near) {
        // A line from before, away from the screen, whose measures are as
        // they were and still fit is kept, which takes no measuring and
        // no planning. Any other stays as it was, to be checked when the
        // page is idle or it comes near.
        const line = { first, count: before }
        const kept = fits(measures, line, shape, false)
          ? keptSystem(measures, line, shape, here)
          : undefined
        if (!kept) here.isChecked = false
        const system = kept ?? here
        made.push(system)
        height += system.height
        first += before
        continue
      }
      // With no line to keep here and lines from before further on, the
      // new lines are made until they meet one of those. Past the lines
      // from before, they are made as far as the screen reaches.
      const meets = keeps && before === undefined && at < old.length
      if (!here?.near && !meets && !endsShort()) break
      const count = fillLine(
        first,
        total,
        (count) => fits(measures, { first, count }, shape, true),
        before,
      )
      const system = this.systemFor(measures, { first, count }, here)
      made.push(system)
      height += system.height
      first += count
    }
    if (this.movesLines(made)) {
      this.keepPlace(() => this.replace(0, old.length, made))
      this.findNear()
    } else {
      this.replace(0, old.length, made)
    }
    // A system away from the screen keeps its old drawing until it comes
    // near, however many systems an edit reflows.
    for (const system of made) {
      if (system.near) this.draw(system)
    }
    this.queueTurn()
  }

  // Whether putting `made` in the place of every system changes the
  // height or the number of the lines down to the last one near the
  // screen. Only such a change can move what is on the screen, and most
  // edits make none.
  private movesLines(made: System[]): boolean {
    const last = this.systems.findLastIndex(({ near }) => near)
    return this.systems.slice(0, last + 1).some((old, index) => {
      const now = made[index]
      return now?.element !== old.element || now.height !== old.height
    })
  }

  // Breaks lines out of the measures as they are now, measuring those that
  // are not measured, from system `from` on, or past the last system where
  // `from` is how many there are. It stops where `isEnough` says so of the
  // measures before the one it is given, or at a line that is already
  // checked, but only where a line started before, so the new lines meet
  // the old ones.
  //
  // A system whose drawing is up to date may be on the screen, so it is
  // left as it is: a line that is being filled ends before its first
  // measure.
  private check(from: number, isEnough: (end: number) => boolean): void {
    const { measures } = this
    if (!measures) return
    const old = this.systems
    const total = measures.count
    const last = old.at(-1)
    const made: System[] = []
    let at = from
    let ahead = from
    const isHeld = (measure: number) => {
      while (startOf(old[ahead]) < measure) ahead += 1
      const system = old[ahead]
      return (
        system !== undefined &&
        startOf(system) === measure &&
        this.isDrawn(system)
      )
    }
    let first = Math.min(startOf(old[from]), last ? endOf(last) : 0)
    while (first < total) {
      while (startOf(old[at]) < first) at += 1
      const here = startOf(old[at]) === first ? old[at] : undefined
      const meets = here !== undefined || at >= old.length
      if (meets && made.length > 0 && (here?.isChecked || isEnough(first))) {
        break
      }
      const before = here && this.countToKeep(here, total)
      const count = fillLine(
        first,
        total,
        (count) => fits(measures, { first, count }, this.shape, true),
        before,
        isHeld,
      )
      made.push(this.systemFor(measures, { first, count }, here))
      first += count
    }
    while (startOf(old[at]) < first) at += 1
    // Lines added after the last one move nothing.
    const isAdding = from === old.length
    if (isAdding) this.replace(from, at, made)
    let changed =
      !isAdding && this.keepPlace(() => this.replace(from, at, made))
    if (!isAdding) this.findNear()
    for (const system of made) {
      if (system.near && this.draw(system)) changed = true
    }
    if (changed) this.tellPlaced()
  }

  // Says that systems were drawn or moved, once whatever asked for a
  // system has it: it may be laying things over the systems itself.
  private tellPlaced(): void {
    if (this.isTelling) return
    this.isTelling = true
    queueMicrotask(() => {
      this.isTelling = false
      if (this.measures) this.onPlaced()
    })
  }

  // Puts `made` in the place of the systems from `from` up to `to`, in
  // the column and on the page.
  private replace(from: number, to: number, made: System[]): void {
    const elements = new Set(made.map(({ element }) => element))
    // How tall each element is now, so that none is read from the page.
    const heights = new Map<HTMLDivElement, number>()
    for (const { element, height } of this.systems.slice(from, to)) {
      heights.set(element, height)
      if (elements.has(element)) continue
      this.observer.unobserve(element)
      element.remove()
    }
    this.systems.splice(from, to - from, ...made)
    let next =
      from === 0
        ? this.root.firstChild
        : (this.systems[from - 1]?.element.nextSibling ?? null)
    for (const { element, height } of made) {
      if (heights.get(element) !== height) {
        element.style.height = `${height}px`
      }
      if (element === next) next = element.nextSibling
      else this.root.insertBefore(element, next)
    }
  }

  // The first line that starts at or under a height down the page, or
  // where there is none the last line, as its first measure and how far
  // down the page it starts, in CSS pixels.
  private lineFrom(y: number): Held | undefined {
    let top = 0
    let last: Held | undefined
    for (const system of this.systems) {
      last = { measure: startOf(system), top }
      if (top >= y) break
      top += system.height
    }
    return last
  }

  // How far down the page the line with a measure starts, in CSS pixels.
  private topOf(measure: number): number {
    let top = 0
    for (const system of this.systems) {
      if (endOf(system) > measure) break
      top += system.height
    }
    return top
  }

  // Where the page is: how far down the systems the screen ends, with the
  // margin they are drawn in, and the line it is held by, which is the
  // first that is whole on the screen.
  private place(): Place {
    const { top, bottom } = this.screen()
    return { edge: top, reach: bottom + NEAR, held: this.lineFrom(top) }
  }

  // Makes a change to the lines that may be over the screen, and scrolls
  // by as much as it moved the first line that is whole on the screen, so
  // the page stays where it is under the reader. A line cut off by the top
  // of the screen may change its height, and then it is its top that
  // moves. Says whether the page was moved.
  private keepPlace(change: () => void): boolean {
    const { edge, held } = this.place()
    // Where a change leaves the page shorter than it is scrolled, the
    // browser pulls it back at once, so the place to scroll from is the
    // one before the change.
    const from = this.scroller.scrollTop
    change()
    // With the first system's top on the screen, nothing is over it.
    if (!held || edge <= 0) return false
    const moved = this.topOf(held.measure) - held.top
    // A scroll position may be kept in whole pixels only, and setting one
    // can end a scroll that is still gliding, so none is set for nothing.
    this.owed += moved
    const whole = Math.round(this.owed)
    if (whole !== 0) this.scroller.scrollTop = from + whole
    this.owed -= whole
    return moved !== 0
  }

  // The first system that is still to be checked, as its place among the
  // systems; how many systems there are, when they are checked and the
  // score goes on after them; or undefined when the whole score is laid
  // out.
  private unfinished(): number | undefined {
    const index = this.systems.findIndex(({ isChecked }) => !isChecked)
    if (index >= 0) return index
    const last = this.systems.at(-1)
    const laidOut = last ? endOf(last) : 0
    const total = this.measures?.count ?? 0
    return laidOut < total ? this.systems.length : undefined
  }

  // Lays out some of what is left when the page next has nothing to do,
  // and so on until the whole score is laid out.
  private queueTurn(): void {
    if (this.cancelTurn || this.unfinished() === undefined) return
    this.cancelTurn = whenIdle((milliseconds) => {
      this.cancelTurn = undefined
      const end = performance.now() + milliseconds
      const from = this.unfinished()
      if (from === undefined) return
      this.check(from, () => performance.now() >= end)
      this.queueTurn()
    })
  }

  // Whether a system's drawing is of its measures as they are now.
  private isDrawn(system: System): boolean {
    return system.isChecked && sameInputs(system.drawnFrom, system.inputs)
  }

  // Draws a system unless its drawing is already up to date, and says
  // whether it drew.
  private draw(system: System): boolean {
    const { measures } = this
    if (!measures || !system.isChecked || this.isDrawn(system)) return false
    system.element.replaceChildren()
    const renderer = new Renderer(system.element, Renderer.Backends.SVG)
    const { width, look } = this.shape
    const { scale } = look
    renderer.resize(width, system.height)
    const context = renderer.getContext()
    context.scale(scale, scale)
    const marks = { number: system.number, octaveMarks: look.octaveMarks }
    system.geometry = drawSystem(
      context,
      measures.drawnTo(endOf(system)),
      system.plan,
      marks,
      measures.score,
    )
    system.drawnFrom = system.inputs
    return true
  }

  // Takes the drawings off the systems far from the screen, which keep
  // their height, so the page does not move. A long score read to its end
  // would else hold the drawing of every system.
  private dropFarDrawings(): void {
    const first = this.systems.findIndex(({ near }) => near)
    const last = this.systems.findLastIndex(({ near }) => near)
    if (first < 0) return
    this.systems.forEach((system, index) => {
      const isKept = index >= first - KEPT_DRAWN && index <= last + KEPT_DRAWN
      if (isKept || system.drawnFrom === undefined) return
      system.element.replaceChildren()
      system.drawnFrom = undefined
      system.geometry = undefined
    })
  }

  // Lays the whole score out and draws every system, for printing.
  drawAll(): void {
    for (
      let from = this.unfinished();
      from !== undefined;
      from = this.unfinished()
    ) {
      this.check(from, () => false)
    }
    for (const system of this.systems) this.draw(system)
  }

  // The system a measure is on, with its drawing up to date. It is laid
  // out and drawn now where it was not, unless `onlyIfDrawn` says to leave
  // it, and then there is none. A system drawn so is told of as placed:
  // what is laid over the score may have passed it by while it had no
  // drawing.
  drawnWith(measure: number, onlyIfDrawn: boolean): System | undefined {
    const find = () => this.systems.find((system) => holds(system, measure))
    let system = find()
    if (onlyIfDrawn) return system && this.isDrawn(system) ? system : undefined
    const total = this.measures?.count ?? 0
    if (system && !system.isChecked) {
      this.check(this.systems.indexOf(system), () => true)
      system = find()
    } else if (!system && measure >= 0 && measure < total) {
      this.check(this.systems.length, (end) => end > measure)
      system = find()
    }
    if (system && this.draw(system)) this.tellPlaced()
    return system
  }

  // The system across a height down the column, with its drawing up to
  // date.
  drawnAt(y: number): System | undefined {
    const find = () =>
      this.systems.find(
        ({ element }) =>
          y >= element.offsetTop &&
          y < element.offsetTop + element.offsetHeight,
      )
    let system = find()
    if (system && !system.isChecked) {
      this.check(this.systems.indexOf(system), () => true)
      system = find()
    }
    if (system && this.draw(system)) this.tellPlaced()
    return system
  }

  destroy(): void {
    this.cancelTurn?.()
    this.measures = undefined
    this.observer.disconnect()
    this.root.replaceChildren()
    this.scroller.style.overflowAnchor = ''
  }
}
