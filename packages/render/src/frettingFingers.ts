// The numbers of a guitar's fretting fingers, beside the heads they stop.

import { staffLine, type Clef, type Event } from '@gakufu/core'
import {
  BoundingBox,
  Modifier,
  StringNumber,
  type StaveNote,
} from 'vexflow/bravura'
import { FINGER_HEIGHT, FINGER_SIZE } from './markRoom.ts'
import { SPACE } from './rows.ts'
import { headIndexes } from './staveNote.ts'

// The room a fretting finger's number takes beside its head, and how far
// it is moved toward the head from where a circled string number stands.
const FRETTING_FINGER_WIDTH = 12
const FRETTING_FINGER_SHIFT = 4

// Where a column of signs stands that are each to be level with a line of the
// staff, in half spaces. Those closer than `apart` are moved up and down
// by the least that parts them, about the middle of their lines.
function spreadOver(lines: number[], apart: number): number[] {
  const downward: number[] = []
  for (const line of lines) {
    downward.push(Math.max(line, (downward.at(-1) ?? -Infinity) + apart))
  }
  const upward: number[] = []
  for (const line of lines.toReversed()) {
    upward.unshift(Math.min(line, (upward[0] ?? Infinity) - apart))
  }
  return downward.map((line, index) => (line + (upward[index] ?? line)) / 2)
}

// A fretting finger's number, drawn in a group of its own so that it can
// be told on the page from the head it is drawn with.
class FrettingFinger extends StringNumber {
  override draw(): void {
    const ctx = this.checkContext()
    ctx.openGroup('fretting-finger')
    super.draw()
    ctx.closeGroup()
  }

  // VexFlow leaves a string's number at the corner of the page as far as
  // boxes go, and a note's box is stretched to its modifiers'. This one is
  // on its head, so that a note is as wide with a finger as without.
  override getBoundingBox(): BoundingBox {
    const note = this.checkAttachedNote()
    const y = note.getYs()[this.checkIndex()]
    return new BoundingBox(note.getAbsoluteX(), y ?? 0, 0, 0)
  }
}

// A guitar's fretting fingers, each to the left of the head it stops and of
// any sign before that head. They stand in one straight column, so the
// numbers of heads a second apart are not quite level with them. VexFlow's
// own modifier for a fretting finger stands between the sign and the head,
// which parts the sign from its note, so the number is its modifier for a
// string's number, which keeps outside the signs, drawn without its circle.
export function addFrettingFingers(
  drawn: StaveNote,
  event: Event,
  clef: Clef,
): void {
  const heads = headIndexes(event)
  const fingered = event.notes
    .map((note, index) => ({
      finger: note.finger,
      line: staffLine(clef, note),
      head: heads[index] ?? 0,
    }))
    .filter(({ finger }) => finger !== undefined)
    .toSorted((a, b) => a.line - b.line || b.head - a.head)
  const places = spreadOver(
    fingered.map(({ line }) => line),
    2 * FINGER_HEIGHT,
  )
  fingered.forEach(({ finger, line, head }, index) => {
    const number = new FrettingFinger(String(finger))
      .setDrawCircle(false)
      .setPosition(Modifier.Position.LEFT)
      .setOffsetX(FRETTING_FINGER_SHIFT)
      .setOffsetY((((places[index] ?? line) - line) * SPACE) / 2)
    number.setFont(undefined, FINGER_SIZE, 'normal')
    number.setWidth(FRETTING_FINGER_WIDTH)
    drawn.addModifier(number, head)
  })
}
