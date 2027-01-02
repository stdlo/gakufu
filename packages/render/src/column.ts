// The column of systems a score is drawn as, each its own SVG, kept in
// step with the score by redrawing only the systems whose measures
// changed, and only while they are near the screen: one far from it has
// its height and no drawing. A long score is not laid out whole before any
// of it is shown: its first line comes first, then the others near the
// screen, and the rest when the page has nothing else to do.

import type { Score } from '@gakufu/core'
import {
  countFrom,
  endOf,
  fittedLook,
  holds,
  isSameLook,
  keptSystem,
  lineWidth,
  needsOtherSize,
  startOf,
  systemFor,
  type Held,
  type Look,
  type Shape,
  type System,
  type Writing,
} from './columnLine.ts'
import { NEAR, PagePlace, topIn, type Place } from './columnPlace.ts'
import { Measures, sameInputs } from './measures.ts'
import { layOutSystem } from './layOut.ts'
import { Paper } from './paper.ts'
import { hasLessMotion, slideDown, slideLine } from './slide.ts'
import { stillSystem } from './stillLine.ts'
import { drawSystem } from './system.ts'

export type { Look, System, Writing }

// How long one turn of laying out in the page's idle time goes on starting
// lines, in milliseconds: short enough to fit between two frames. It ends
// with the line it is on, and only where the new lines meet those from
// before, so a turn can take longer: in a score of 1,000 measures the
// longest took twice as long.
const TURN_MS = 8

// How long a turn waits for the page to be idle before it is taken anyway.
// Chromium was seen to give a still page no idle time at all while a score
// was being edited, and the lines away from the screen were never laid out.
const IDLE_WAIT_MS = 100
// The same while a score opens and its lines end on the screen: only until
// what was pressed is answered and a frame is shown.
const OPENING_WAIT_MS = 1
// How many systems before the first one near the screen, and after the
// last, keep their drawing: enough that scrolling a little way back and
// forth draws nothing again.
const KEPT_DRAWN = 8
// How many of the lines measured last keep what they were laid out as, for
// their drawing: more than a tall screen shows of them.
const LAYOUTS_HELD = 24

// Runs something when the page next has nothing to do, or once it has waited
// `timeout` milliseconds for that, with how many milliseconds it may take, and
// returns what calls that off. A browser that can't say when it is idle runs it
// after a moment.
function whenIdle(
  run: (milliseconds: number) => void,
  timeout: number,
): () => void {
  if ('requestIdleCallback' in window) {
    const request = requestIdleCallback(
      (deadline) =>
        run(
          deadline.didTimeout
            ? TURN_MS
            : Math.min(deadline.timeRemaining(), TURN_MS),
        ),
      { timeout },
    )
    return () => cancelIdleCallback(request)
  }
  const timer = setTimeout(() => run(TURN_MS), 1)
  return () => clearTimeout(timer)
}

export class Column {
  private readonly root: HTMLElement
  private readonly scroller: HTMLElement
  private readonly onPlaced: () => void
  private readonly page: PagePlace
  private measures: Measures | undefined
  // The lines laid out so far, from the first measure on. Those of a long
  // score may not reach its end yet.
  private systems: System[] = []
  private shape: Shape = {
    width: 0,
    look: {
      scale: 1,
      smallest: 1,
      measureNumbers: true,
      octaveMarks: true,
    },
  }
  // The shape that was asked for, where the music may be larger.
  private asked: Shape = this.shape
  private readonly observer: IntersectionObserver
  // How far down the column the lines of a score that is opening are to reach
  // before those near the screen are all there, in CSS pixels. Undefined once
  // they are.
  private opensTo: number | undefined
  // Calls off the turn of laying out that waits for the page to be idle.
  private cancelTurn: (() => void) | undefined
  private isTelling = false

  // `scroller` is the element the score scrolls in. `onPlaced` is called
  // after systems are drawn as they come near the screen, or moved as the
  // lines over them are laid out, so whatever is laid over them can be
  // placed.
  constructor(root: HTMLElement, scroller: HTMLElement, onPlaced: () => void) {
    this.root = root
    this.scroller = scroller
    this.onPlaced = onPlaced
    this.page = new PagePlace(root, scroller, () => this.systems)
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
          if (!system.near) {
            system.layout = undefined
            continue
          }
          if (!system.isChecked) this.check(index, () => true)
          else if (this.draw(system)) drew = true
        }
        this.dropFarDrawings()
        if (drew) this.tellPlaced()
      },
      { root: scroller, rootMargin: `${NEAR}px 0px` },
    )
  }

  // The size the music is drawn at, which may be smaller than was asked.
  get scale(): number {
    return this.shape.look.scale
  }

  // What a line from before keeps of its measures if they still fit, or
  // undefined when it is filled afresh: where the score now ends before
  // the line did, and where the score's last line is no longer its last,
  // since measures were added after it.
  private toKeep(old: System, total: number): Held | undefined {
    const isKept = old.isLast ? endOf(old) === total : endOf(old) <= total
    const { closeness, plan } = old
    return isKept ? { count: plan.line.count, closeness } : undefined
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

  // Shows a score at a width in CSS pixels. The lines near the screen are
  // laid out at once, but for those of a score that is opening: its first line
  // is shown as soon as it is there, and the others follow a few at a time, so
  // that the page answers in between. Of the lines away from the screen, those
  // whose measures an edit left alone are kept, which after an edit to a few
  // notes is every line. One that would have to be measured, broken, or planned
  // again waits for the page to be idle: one from before stays as it was until
  // then, and where there was none, or the page has another width, the score
  // ends under the screen for now.
  //
  // The line that notes are written in is kept still, and once they are not, for
  // as long as that line is there: going from mode to mode moves nothing. It is
  // laid out anew when writing has gone on to another.
  update(score: Score, width: number, look: Look, writing?: Writing): void {
    const isDrawnSo =
      score === this.measures?.score &&
      width === this.asked.width &&
      isSameLook(look, this.asked.look)
    if (isDrawnSo) {
      this.asked = { ...this.asked, writing }
      this.shape = { ...this.shape, writing }
      return
    }
    this.layOut(score, { width, look, writing })
  }

  // Whether the size of the music stays as it is, since a line is kept still.
  private keepsSize(): boolean {
    return (
      this.asked.writing !== undefined ||
      this.systems.some(({ isStill }) => isStill)
    )
  }

  private needsOtherSize(measures: Measures, made: System[]): boolean {
    return (
      !this.keepsSize() &&
      needsOtherSize(measures, made, this.asked, this.shape.look)
    )
  }

  private layOut(score: Score, asked: Shape): void {
    const old = this.systems
    const { width, look } = asked
    const before = this.measures
    let measures =
      before?.score === score
        ? before
        : new Measures(score, lineWidth(asked), before)
    const isGoingOn =
      width === this.asked.width &&
      look.scale === this.asked.look.scale &&
      (asked.writing !== undefined || this.keepsSize())
    const shape = {
      ...asked,
      look: isGoingOn ? this.shape.look : fittedLook(measures, asked),
    }
    if (measures.lineWidth !== lineWidth(shape)) {
      measures = new Measures(score, lineWidth(shape), measures)
    }
    // At the same width and size, lines that still fit stay as they are.
    const keeps =
      width === this.shape.width && shape.look.scale === this.shape.look.scale
    this.measures = measures
    this.shape = shape
    this.asked = asked
    const total = measures.count
    const made: System[] = []
    let at = 0
    let first = 0
    let height = 0
    // Where the page is, read when the first line needs it, and how far
    // down the new lines the one it is held by starts.
    let place: Place | undefined
    let heldTop: number | undefined
    // A score that is opening has at least one line laid out now, and then as
    // many as one turn has time for.
    const isOpening = old.length === 0 || this.opensTo !== undefined
    const turnEnd = performance.now() + TURN_MS
    this.opensTo = undefined
    // Whether the lines made so far end before the screen will, once the
    // page is put back in its place. Until the line the page is held by is
    // made they do, however far down they reach: narrower lines put it
    // further down the page than it was.
    const endsShort = (): boolean => {
      place ??= this.page.read()
      const { held, reach } = place
      if (!held) return height < reach
      heldTop ??= topIn(made, held.measure)
      return heldTop === undefined || height < heldTop + reach - held.top
    }
    while (first < total) {
      while (startOf(old[at]) < first) at += 1
      const here = startOf(old[at]) === first ? old[at] : undefined
      const still =
        keeps && here?.isChecked && before
          ? stillSystem(measures, shape, here, before)
          : undefined
      if (still) {
        made.push(still)
        height += still.height
        first = endOf(still)
        continue
      }
      const held = keeps && here ? this.toKeep(here, total) : undefined
      if (here && held !== undefined && !here.near) {
        // A line from before, away from the screen, whose measures are as
        // they were and still fit is kept, which takes no measuring and
        // no planning. Any other stays as it was, to be checked when the
        // page is idle or it comes near.
        const line = { first, count: held.count }
        const count = countFrom(measures, first, shape, false, held)
        const kept =
          count === held.count
            ? keptSystem(measures, line, shape, here)
            : undefined
        if (!kept) here.isChecked = false
        const system = kept ?? here
        made.push(system)
        height += system.height
        first += held.count
        continue
      }
      // With no line to keep here and lines from before further on, the
      // new lines are made until they meet one of those. Past the lines
      // from before, they are made as far as the screen reaches.
      const meets = keeps && held === undefined && at < old.length
      if (!here?.near && !meets && !endsShort()) break
      const isPastOld = made.length > 0 && at >= old.length
      if (isOpening && isPastOld && performance.now() >= turnEnd) {
        this.opensTo = place?.reach
        break
      }
      const count = countFrom(measures, first, shape, true, held)
      const system = this.systemFor(measures, { first, count }, here)
      made.push(system)
      height += system.height
      first += count
    }
    const settle = this.settling(made)
    if (this.movesLines(made)) {
      this.page.keep(() => this.replace(0, old.length, made))
      this.page.findNear()
    } else {
      this.replace(0, old.length, made)
    }
    // The size was kept for a line that is no longer still.
    const isSizeOver =
      isGoingOn &&
      !this.keepsSize() &&
      fittedLook(measures, asked).scale !== shape.look.scale
    if (isSizeOver || this.needsOtherSize(measures, made)) {
      this.layOut(score, asked)
      return
    }
    // A system away from the screen keeps its old drawing until it comes
    // near, however many systems an edit reflows.
    for (const system of made) {
      if (system.near) this.draw(system)
      else if (system.near === false) system.layout = undefined
    }
    settle?.()
    this.queueTurn()
  }

  // What slides the lines from where they are now to where `made` has them,
  // once it is drawn, where a line that was kept still is laid out anew.
  private settling(made: System[]): (() => void) | undefined {
    const now = new Map(made.map((system) => [system.element, system]))
    const isAnySettled = this.systems.some(
      ({ element, isStill }) => isStill && now.get(element)?.isStill === false,
    )
    if (!isAnySettled || hasLessMotion()) return undefined
    const before = this.systems
      .filter(({ near }) => near)
      .map(({ element, geometry }) => {
        return { element, geometry, top: element.getBoundingClientRect().top }
      })
    return () => {
      const tops = before.map(
        ({ element }) => element.getBoundingClientRect().top,
      )
      before.forEach(({ element, geometry, top }, index) => {
        const system = now.get(element)
        if (!system) return
        slideDown(element, top - (tops[index] ?? top))
        if (!geometry || !system.geometry || geometry === system.geometry) {
          return
        }
        slideLine(element, geometry, system.geometry)
      })
    }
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
      const before = here && this.toKeep(here, total)
      const count = countFrom(measures, first, this.shape, true, before, isHeld)
      made.push(this.systemFor(measures, { first, count }, here))
      // What a line was laid out as is kept for its drawing, but a long score
      // laid out to its end would hold hundreds of them at once.
      const far = made.at(-1 - LAYOUTS_HELD)
      if (far && !far.near) far.layout = undefined
      first += count
    }
    while (startOf(old[at]) < first) at += 1
    // Lines added after the last one move nothing.
    const isAdding = from === old.length
    if (isAdding) this.replace(from, at, made)
    let changed =
      !isAdding && this.page.keep(() => this.replace(from, at, made))
    if (!isAdding) this.page.findNear()
    if (this.needsOtherSize(measures, made)) {
      this.layOut(measures.score, this.asked)
      this.tellPlaced()
      return
    }
    for (const system of made) {
      if (system.near === false) system.layout = undefined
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
    this.keepRoom()
  }

  // Keeps the page as long as the lines near the screen will make it while they
  // are still to come, so that what is under the score is not seen to move.
  private keepRoom(): void {
    if (this.opensTo !== undefined) {
      const height = this.systems.reduce((sum, one) => sum + one.height, 0)
      if (!this.goesOn() || height >= this.opensTo) this.opensTo = undefined
    }
    this.root.style.minHeight =
      this.opensTo === undefined ? '' : `${this.opensTo}px`
  }

  // Whether the score goes on after the lines laid out so far.
  private goesOn(): boolean {
    const last = this.systems.at(-1)
    return (last ? endOf(last) : 0) < (this.measures?.count ?? 0)
  }

  // The first system that is still to be checked, as its place among the
  // systems; how many systems there are, when they are checked and the
  // score goes on after them; or undefined when the whole score is laid
  // out.
  private unfinished(): number | undefined {
    const index = this.systems.findIndex(({ isChecked }) => !isChecked)
    if (index >= 0) return index
    return this.goesOn() ? this.systems.length : undefined
  }

  // Lays out some of what is left when the page next has nothing to do,
  // and so on until the whole score is laid out.
  private queueTurn(): void {
    if (this.cancelTurn || this.unfinished() === undefined) return
    const wait = this.opensTo === undefined ? IDLE_WAIT_MS : OPENING_WAIT_MS
    this.cancelTurn = whenIdle((milliseconds) => {
      this.cancelTurn = undefined
      const end = performance.now() + milliseconds
      const from = this.unfinished()
      if (from === undefined) return
      this.check(from, () => performance.now() >= end)
      this.queueTurn()
    }, wait)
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
    const { width, look } = this.shape
    const { element, height, plan, marks } = system
    const size = { width, height, scale: look.scale }
    const place = JSON.stringify([size, plan.staves])
    // What is drawn stays only where the whole page under it does.
    if (system.paper?.place !== place) {
      system.paper = new Paper(element, place, size)
    }
    const score = measures.drawnTo(endOf(system))
    system.layout ??= layOutSystem(score, measures.score, plan, marks)
    system.geometry = drawSystem(system.paper, score, plan, system.layout)
    system.drawnFrom = system.inputs
    if (system.near === false) system.layout = undefined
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
      system.paper = undefined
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
    for (const system of this.systems) {
      this.draw(system)
      // Else a long score would hold what all of its lines were laid out as.
      if (!system.near) system.layout = undefined
    }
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
    const isIn = measure >= 0 && measure < (this.measures?.count ?? 0)
    // A line that changes the size of the music as it is laid out has the
    // others laid out anew, and this one may then be still to come.
    while (isIn && !system?.isChecked) {
      if (system) this.check(this.systems.indexOf(system), () => true)
      else this.check(this.systems.length, (end) => end > measure)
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
    while (system && !system.isChecked) {
      this.check(this.systems.indexOf(system), () => true)
      system = find()
    }
    if (system && this.draw(system)) this.tellPlaced()
    return system
  }

  // The lines laid out so far, each from its top to its bottom down the
  // column, in CSS pixels, with its first measure. They are told from the
  // systems' heights, so nothing is read from the page.
  lines(): { top: number; bottom: number; first: number }[] {
    let bottom = 0
    return this.systems.map((system) => {
      const top = bottom
      bottom += system.height
      return { top, bottom, first: startOf(system) }
    })
  }

  // Lays out what is not laid out yet of the lines on the screen, of those
  // within a screen of it either way, and of one past them, unless the score
  // ends before: where a turn of the page goes is read from their heights.
  // The first line that is whole on the screen stays where it is.
  layOutAroundScreen(): void {
    for (;;) {
      const { top, bottom } = this.page.screen()
      const reach = bottom - top
      const lines = this.lines()
      const index = this.systems.findIndex(({ isChecked }, at) => {
        const line = lines[at]
        return (
          !isChecked &&
          line !== undefined &&
          line.bottom > top - reach &&
          line.top <= bottom + reach
        )
      })
      if (index >= 0) {
        this.check(index, () => true)
        continue
      }
      const end = lines.at(-1)?.bottom ?? 0
      if (end > bottom + reach || !this.goesOn()) return
      this.check(this.systems.length, () => true)
    }
  }

  // Draws the lines between two heights down the column that are not drawn
  // yet, laying out those that are not laid out, so a page turned to at once
  // is not blank until the observer has seen it. Laying a line out moves
  // only those under it, unless it changes the size of the music, which has
  // this begun again.
  drawBetween(top: number, bottom: number): void {
    const { scale } = this
    let drew = false
    let y = 0
    for (let index = 0; y < bottom; index += 1) {
      const laidOut = this.systems[index]
      const isWanted = laidOut
        ? !laidOut.isChecked && y + laidOut.height > top
        : this.goesOn()
      if (isWanted) this.check(index, () => true)
      if (this.scale !== scale) {
        this.drawBetween(top, bottom)
        return
      }
      const system = this.systems[index]
      if (!system) break
      y += system.height
      if (y > top && this.draw(system)) drew = true
    }
    if (drew) this.tellPlaced()
  }

  destroy(): void {
    this.cancelTurn?.()
    this.measures = undefined
    this.observer.disconnect()
    this.root.replaceChildren()
    this.scroller.style.overflowAnchor = ''
  }
}
