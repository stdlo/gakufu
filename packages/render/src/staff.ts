// The staves of a score counted from the top through all its parts, and
// what is on them.

import type { Part, Score, StaffMeasure } from '@gakufu/core'

export type StaffSlot = { part: number; staff: number }

export function staffSlots(score: Score): StaffSlot[] {
  return score.parts.flatMap((part, partIndex) =>
    part.staves.map((_, staff) => ({ part: partIndex, staff })),
  )
}

export function measuresOf(score: Score, slot: StaffSlot): StaffMeasure[] {
  return score.parts[slot.part]?.staves[slot.staff]?.measures ?? []
}

export function partOf(score: Score, slot: StaffSlot): Part {
  const part = score.parts[slot.part]
  if (!part) throw new RangeError(`No part ${slot.part}`)
  return part
}
