// What the app calls a guitar's hammer-ons, pull-offs, and slides, and says
// when an edit takes one off.

import type { Legato } from '@gakufu/core'

// Each as the app says it.
export const LEGATO_WORD: Record<Legato, string> = {
  hammerOn: 'hammer-on',
  pullOff: 'pull-off',
  slide: 'slide',
}

// What is said of an edit that left hammer-ons, pull-offs, or slides with no
// note to lead to.
export function legatosGone(lost: { legato: Legato }[]): string | undefined {
  const [first] = lost
  if (!first) return undefined
  return lost.length === 1
    ? `A ${LEGATO_WORD[first.legato]} with no note to reach was removed.`
    : `${lost.length} marks with no note to reach were removed.`
}
