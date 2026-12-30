// How a guitar's string is bent under a note, drawn by VexFlow's bend beside
// its head and its fret: an arrow up from it with how far it goes, straight
// where the string is bent before it is plucked, and one back down where it
// is released.

import type { Bend, BentBy, StaffMeasure } from '@gakufu/core'
import {
  Bend as BendSign,
  type BendPhrase,
  type BoundingBox,
  type StaveNote,
  type TabNote,
} from 'vexflow/bravura'
import { boxOnHead } from './signBox.ts'
import { SPACE } from './space.ts'

const AMOUNTS: Record<BentBy, string> = {
  0.5: '¼',
  1: '½',
  2: 'full',
  3: '1½',
  4: '2',
}

// The room an arrow up and its words take over what is highest under them, in
// spaces.
export const BEND_HEIGHT = 2.4
// How much more than the room over every tablature a bend needs there.
const ROOM_OVER_TAB = SPACE
const LINE_WIDTH = 1

// Drawn as dark as the staff, where VexFlow's own is gray.
class Arrow extends BendSign {
  constructor(phrase: BendPhrase[]) {
    super(phrase)
    this.setStyleLine({ lineWidth: LINE_WIDTH })
  }

  override getBoundingBox(): BoundingBox {
    return boxOnHead(this)
  }
}

// Adds the bend of a note to its head or its fret, by its place among those
// of the drawn event.
export function addBend(
  drawn: StaveNote | TabNote,
  bend: Bend | undefined,
  place: number,
): void {
  if (!bend) return
  const text = AMOUNTS[bend.by]
  // With a width given, the straight arrow has its words over it and no line
  // along the top, which it has only where it leads to a release.
  const up = bend.before
    ? {
        type: BendSign.PREBEND,
        text,
        ...(!bend.released && { width: SPACE }),
      }
    : { type: BendSign.UP, text }
  const back = bend.released ? [{ type: BendSign.DOWN, text: '' }] : []
  drawn.addModifier(new Arrow([up, ...back]), place)
}

// The room the bends of a staff's notes need over its tablature.
export function bendsRoom(measures: StaffMeasure[]): number {
  const hasBend = measures.some(({ voices }) =>
    voices.some(({ events }) =>
      events.some(({ notes }) => notes.some(({ bend }) => bend)),
    ),
  )
  return hasBend ? ROOM_OVER_TAB : 0
}
