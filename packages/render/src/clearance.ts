// The room between the signs drawn around a staff.

import type { Side } from '@gakufu/core'
import { MARK_GAP } from './markRoom.ts'
import { SPACE } from './space.ts'

export type Box = { x: number; y: number; w: number; h: number }

export function movedDown(box: Box, by: number): Box {
  return { ...box, y: box.y + by }
}

// Signs side by side may stand closer than those over one another.
const GAP_ALONG = 0.2 * SPACE

// Whether two things are over one another on the page, or nearly.
export function isAcross(
  a: { x: number; w: number },
  b: { x: number; w: number },
): boolean {
  return a.x < b.x + b.w + GAP_ALONG && a.x + a.w > b.x - GAP_ALONG
}

// Where a sign that would start at `edge`, and goes outward from its staff,
// starts so that it is this far clear of everything in its way.
export function clearOf(
  inTheWay: Box[],
  side: Side,
  edge: number,
  { left, right, height }: { left: number; right: number; height: number },
  gap = MARK_GAP * SPACE,
): number {
  const outward = side === 'above' ? -1 : 1
  // As distances outward, the nearest first: what the sign has moved past is
  // behind it for good.
  const boxes = inTheWay
    .filter((box) => isAcross(box, { x: left, w: right - left }))
    .map(({ y, h }) =>
      side === 'above' ? { near: -(y + h), far: -y } : { near: y, far: y + h },
    )
    .toSorted((a, b) => a.near - b.near)
  let from = edge * outward
  for (const { near, far } of boxes) {
    const isMet = near < from + height + gap && far > from - gap
    if (isMet) from = far + gap
  }
  return from * outward
}
