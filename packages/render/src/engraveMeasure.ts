// One measure across every staff of a score as VexFlow objects, with the
// formatter that spaces them.

import type { Score } from '@gakufu/core'
import { Formatter, type Voice } from 'vexflow/bravura'
import { engraveStaff, type EngravedStaff } from './engrave.ts'
import { staffSlots } from './staff.ts'

export type EngravedMeasure = {
  // From the top staff down.
  staves: EngravedStaff[]
  formatter: Formatter
  // What takes room in the measure, and what only follows it.
  voices: Voice[]
  roomlessVoices: Voice[]
}

export function engraveMeasure(
  score: Score,
  index: number,
  hasOctaveMarks: boolean,
): EngravedMeasure {
  const formatter = new Formatter()
  const staves = staffSlots(score).map((slot) =>
    engraveStaff(score, slot, index, hasOctaveMarks),
  )
  const voices = staves.flatMap(({ noteVoices, textVoices, tabVoices }) => {
    const group = [...noteVoices, ...textVoices]
    formatter.joinVoices(group)
    for (const voice of tabVoices) formatter.joinVoices([voice])
    return [...group, ...tabVoices]
  })
  const roomlessVoices = staves.flatMap((staff) => staff.roomlessVoices)
  formatter.joinVoices(roomlessVoices)
  return { staves, formatter, voices, roomlessVoices }
}
