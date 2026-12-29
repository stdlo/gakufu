// Makes the model's octave lines from the starts and stops a part's file has.

import type { OctaveLine, OctaveLineKind, Staff, StaffTime } from '../model.ts'
import { isEarlier } from '../octaveLines.ts'
import { octaveLineOverNotes, octaveLinesApart } from '../settleOctaveLines.ts'
import { inOrder, type RawPart } from './rawPart.ts'
import type { Reporter } from './report.ts'

// The octave lines of each staff, each from the time the file starts it at
// the first note after the file starts it up to the end of the last note
// before the file stops it, which is how the model holds one. A stop
// ends the line of its number, on its own staff where two staves have one
// open under the same number, as files that number every line 1 do. One the
// file never stops has no length, and one that starts while its staff has
// another has no place.
export function octaveLinesOf(
  part: RawPart,
  staves: Staff[],
  reporter: Reporter,
): OctaveLine[][] {
  const lines: OctaveLine[][] = staves.map(() => [])
  const open: {
    kind: OctaveLineKind
    from: StaffTime
    staff: number
    number: string
  }[] = []
  const dropped = (measure: number, why: string) => {
    reporter.dropped(`Octave lines that ${why}`, measure)
  }
  for (const mark of inOrder(part, 'octaveLines')) {
    const time = { measure: mark.measure, tick: Math.round(mark.tick) }
    const { staff, number } = mark
    if (mark.type === 'start') {
      if (open.some((line) => line.staff === staff)) {
        dropped(time.measure, 'overlap another')
      } else {
        open.push({ kind: mark.kind, from: time, staff, number })
      }
      continue
    }
    const numbered = open.filter((line) => line.number === number)
    const stopped = numbered.find((line) => line.staff === staff) ?? numbered[0]
    const held = stopped && staves[stopped.staff]
    if (!stopped || !held) continue
    open.splice(open.indexOf(stopped), 1)
    const { kind, from } = stopped
    if (!isEarlier(from, time)) {
      dropped(time.measure, 'end before they start')
      continue
    }
    const line = octaveLineOverNotes(held, { kind, from, to: time })
    if (line) lines[stopped.staff]?.push(line)
    else dropped(from.measure, 'have no note under them')
  }
  for (const { from } of open) dropped(from.measure, 'miss an end')
  return lines.map(octaveLinesApart)
}
