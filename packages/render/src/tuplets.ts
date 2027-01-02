// The tuplets of a voice, and how they are drawn.

import { durationTicks, type Event, type Side } from '@gakufu/core'
import { Tuplet, type Note } from 'vexflow/bravura'

// A tuplet's events in their voice, from one index up to another.
export type TupletRun = {
  from: number
  to: number
  actual: number
  normal: number
}

// The tuplet groups of a voice: each run of events in one tuplet, closed
// as soon as it adds up to a whole number of its plain note values.
export function tupletRuns(events: Event[]): TupletRun[] {
  const runs: TupletRun[] = []
  let open: (TupletRun & { ticks: number; smallest: number }) | undefined
  events.forEach((event, index) => {
    const tuplet = event.duration.tuplet
    if (
      open &&
      (!tuplet ||
        tuplet.actual !== open.actual ||
        tuplet.normal !== open.normal)
    ) {
      runs.push(open)
      open = undefined
    }
    if (!tuplet) return
    const plain = durationTicks({ base: event.duration.base, dots: 0 })
    open ??= { from: index, to: index, ...tuplet, ticks: 0, smallest: plain }
    open.to = index + 1
    open.ticks += durationTicks(event.duration)
    open.smallest = Math.min(open.smallest, plain)
    if (open.ticks % (open.normal * open.smallest) === 0) {
      runs.push(open)
      open = undefined
    }
  })
  if (open) runs.push(open)
  return runs
}

function locationOf(side: Side): number {
  return side === 'above' ? Tuplet.LOCATION_TOP : Tuplet.LOCATION_BOTTOM
}

// A tuplet's number, with its bracket when no beam joins its notes. VexFlow
// places it by its notes' stems, and knows nothing of the marks drawn there.
export class StaffTuplet extends Tuplet {
  private readonly ownOffset = this.options.yOffset

  // The side of its staff it stands on.
  getSide(): Side {
    return this.options.location === Tuplet.LOCATION_TOP ? 'above' : 'below'
  }

  // Gives it a bracket on a side, as one has whose notes no one beam joins.
  // VexFlow puts it by the stem of its first note where a beam is near it.
  setBracket(side: Side): void {
    this.setBracketed(true)
    this.setTupletLocation(locationOf(side))
  }

  // Moves it down the page, or up by less than nothing.
  moveBy(distance: number): void {
    this.options.yOffset += distance
  }

  // Puts it where its own notes have it, wherever it was moved.
  moveBack(): void {
    this.options.yOffset = this.ownOffset
  }
}

// The side of its staff a tuplet with a bracket stands on: over the notes, and
// under those of a second voice, where their stems are.
export function bracketSide(voice: number, voices: number): Side {
  return voices > 1 && voice > 0 ? 'below' : 'above'
}

// Makes the tuplets of a voice's drawn notes, on a side of the staff. A beam
// over all of one puts it by its stems.
export function tuplets(
  notes: Note[],
  runs: TupletRun[],
  side: Side = 'above',
): StaffTuplet[] {
  return runs.map(
    (run) =>
      new StaffTuplet(notes.slice(run.from, run.to), {
        numNotes: run.actual,
        notesOccupied: run.normal,
        location: locationOf(side),
      }),
  )
}
