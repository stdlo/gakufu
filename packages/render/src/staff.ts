// The staves of a score counted from the top through all its parts, and
// what is on them.

import {
  STANDARD_GUITAR_TUNING,
  writtenMeasures,
  type Part,
  type Score,
  type StaffMeasure,
} from '@gakufu/core'

export type StaffSlot = { part: number; staff: number }

export function staffSlots(score: Score): StaffSlot[] {
  return score.parts.flatMap((part, partIndex) =>
    part.staves.map((_, staff) => ({ part: partIndex, staff })),
  )
}

// A staff's measures as they sound.
export function soundingOf(score: Score, slot: StaffSlot): StaffMeasure[] {
  return score.parts[slot.part]?.staves[slot.staff]?.measures ?? []
}

// A staff's measures as they are written, which is what is drawn: under an
// octave line the notes stand an octave or two from where they sound.
export function measuresOf(score: Score, slot: StaffSlot): StaffMeasure[] {
  const staff = score.parts[slot.part]?.staves[slot.staff]
  return staff ? writtenMeasures(staff) : []
}

export function partOf(score: Score, slot: StaffSlot): Part {
  const part = score.parts[slot.part]
  if (!part) throw new RangeError(`No part ${slot.part}`)
  return part
}

// The open strings of the tablature under a staff, or undefined where none
// is shown. It stands under a part's first staff only, and a part that is
// no guitar's is played on one in standard tuning.
export function tabTuning(score: Score, slot: StaffSlot): number[] | undefined {
  const part = partOf(score, slot)
  if (!part.showTab || slot.staff > 0) return undefined
  return part.tuning ?? STANDARD_GUITAR_TUNING
}
