// The room between the signs drawn around a staff.

import type { Side } from '@gakufu/core'
import { MARK_GAP } from './markRoom.ts'
import { SPACE } from './space.ts'

export type Box = { x: number; y: number; w: number; h: number }

const GAP_OUTWARD = MARK_GAP * SPACE
// Signs side by side may stand closer than those over one another.
const GAP_ALONG = 0.2 * SPACE

// Where a sign that would start at `edge`, and goes outward from its staff,
// starts so that it is clear of everything in its way.
export function clearOf(
  inTheWay: Box[],
  side: Side,
  edge: number,
  { left, right, height }: { left: number; right: number; height: number },
): number {
  const outward = side === 'above' ? -1 : 1
  // As distances outward, the nearest first: what the sign has moved past is
  // behind it for good.
  const boxes = inTheWay
    .filter(({ x, w }) => x < right + GAP_ALONG && x + w > left - GAP_ALONG)
    .map(({ y, h }) =>
      side === 'above' ? { near: -(y + h), far: -y } : { near: y, far: y + h },
    )
    .toSorted((a, b) => a.near - b.near)
  let from = edge * outward
  for (const { near, far } of boxes) {
    const isMet = near < from + height + GAP_OUTWARD && far > from - GAP_OUTWARD
    if (isMet) from = far + GAP_OUTWARD
  }
  return from * outward
}
