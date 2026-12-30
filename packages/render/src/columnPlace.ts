// Where the page is over the column of systems, and keeping it there
// while the lines over the screen change.

import { endOf, holds, startOf, type System } from './columnLine.ts'
import { scaleOf } from './scale.ts'

// How far past the screen systems are laid out and drawn, in CSS pixels.
export const NEAR = 600

// A line of the column as the page is held by it: its first measure, and
// how far down the column it starts, in CSS pixels.
type Held = { measure: number; top: number }

// Where the page is over the column: how far down it the screen starts
// and, with the margin systems are drawn in, ends, and the line the page
// is held by.
export type Place = { edge: number; reach: number; held: Held | undefined }

// How far down some systems the one with a measure starts, in CSS pixels,
// or undefined where none has it.
export function topIn(systems: System[], measure: number): number | undefined {
  let top = 0
  for (const system of systems) {
    if (holds(system, measure)) return top
    top += system.height
  }
  return undefined
}

export class PagePlace {
  private readonly root: HTMLElement
  private readonly scroller: HTMLElement
  private readonly systems: () => System[]
  // The part of a pixel the page has still to be scrolled by.
  private owed = 0

  // `scroller` is the element the column's `root` scrolls in, and `systems`
  // gives the column's systems as they are now.
  constructor(
    root: HTMLElement,
    scroller: HTMLElement,
    systems: () => System[],
  ) {
    this.root = root
    this.scroller = scroller
    this.systems = systems
  }

  // How far down the systems the screen starts and ends.
  screen(): { top: number; bottom: number } {
    const screen = this.scroller.getBoundingClientRect()
    const top = this.root.getBoundingClientRect().top
    const scale = scaleOf(this.root)
    return {
      top: (screen.top - top) / scale,
      bottom: (screen.bottom - top) / scale,
    }
  }

  // Says of each system the observer has not told of yet whether it is
  // near the screen, from the heights of the systems over it. A line that
  // was broken anew on the screen would else be blank in the frame the
  // observer waits for.
  findNear(): void {
    if (this.systems().every(({ near }) => near !== undefined)) return
    const { top, bottom } = this.screen()
    let y = 0
    for (const system of this.systems()) {
      system.near ??= y + system.height > top - NEAR && y < bottom + NEAR
      y += system.height
    }
  }

  // The first line that starts at or under a height down the page, or
  // where there is none the last line, as its first measure and how far
  // down the page it starts, in CSS pixels.
  private lineFrom(y: number): Held | undefined {
    let top = 0
    let last: Held | undefined
    for (const system of this.systems()) {
      last = { measure: startOf(system), top }
      if (top >= y) break
      top += system.height
    }
    return last
  }

  // How far down the page the line with a measure starts, in CSS pixels.
  private topOf(measure: number): number {
    let top = 0
    for (const system of this.systems()) {
      if (endOf(system) > measure) break
      top += system.height
    }
    return top
  }

  // Where the page is: how far down the systems the screen ends, with the
  // margin they are drawn in, and the line it is held by, which is the
  // first that is whole on the screen.
  read(): Place {
    const { top, bottom } = this.screen()
    return { edge: top, reach: bottom + NEAR, held: this.lineFrom(top) }
  }

  // Makes a change to the lines that may be over the screen, and scrolls
  // by as much as it moved the first line that is whole on the screen, so
  // the page stays where it is under the reader. A line cut off by the top
  // of the screen may change its height, and then it is its top that
  // moves. Says whether the page was moved.
  keep(change: () => void): boolean {
    const { edge, held } = this.read()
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
    this.owed += moved * scaleOf(this.root)
    const whole = Math.round(this.owed)
    if (whole !== 0) this.scroller.scrollTop = from + whole
    this.owed -= whole
    return moved !== 0
  }
}
