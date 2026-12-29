// The marks of a hand on a neck or on keys, told apart by how they are drawn
// and not by colour alone: the notes at the cursor filled, the rest of the
// hand in outline, and where it goes next in a broken outline.

export type HandMark = 'now' | 'hand' | 'next'

// The class of a mark. One that stays where it is for the next shape has a
// ring round it.
export function markClass(mark: HandMark, stays = false): string {
  return stays ? `mark ${mark} stays` : `mark ${mark}`
}
