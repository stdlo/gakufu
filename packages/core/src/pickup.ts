// The first measure of a file that does not say it is a pickup.

import { isRest, type Score } from './model.ts'
import type { Reporter } from './musicxml/report.ts'
import { measureTicks, voiceTicks } from './ticks.ts'

export function reportPickup(reporter: Reporter): void {
  reporter.changed('A short first measure, read as a pickup', 0)
}

// Whether the first measure is short as a pickup is: every staff that has
// notes there stops at the same place before the barline. Staves that stop
// at different places, or a second voice that goes on past the first, are
// a mistake, which is left to be seen. One measure alone leads into
// nothing.
export function startsShort(score: Score): boolean {
  const [first, second] = score.measures
  if (!first || !second || first.pickup) return false
  const staves = score.parts.flatMap((part) =>
    part.staves.map((staff) => staff.measures[0]?.voices ?? []),
  )
  const hasNotes = staves
    .flat()
    .some(({ events }) => events.some((event) => !isRest(event)))
  const lengths = staves.flatMap(([upper, ...others]) => {
    if (!upper || upper.events.length === 0) return []
    const length = voiceTicks(upper)
    return [length, ...others.map(voiceTicks).filter((ticks) => ticks > length)]
  })
  const [length = 0, ...rest] = lengths
  return (
    hasNotes &&
    length < measureTicks(first.time) &&
    rest.every((other) => other === length)
  )
}
