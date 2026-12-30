// The beams of a file, kept in the measures that don't add up to their time. A
// page that prints no figure over a group of three or six leaves its beam to say
// that the notes are one, and with the beam it can be told which they are. A
// measure that is short may be too long once a time signature that was read
// wrong is put right.

import { isRest, type Beam, type Score, type Staff } from '../model.ts'
import { unevenMeasures } from '../ticks.ts'
import type { RawEvent, RawMeasure, RawPart } from './rawPart.ts'

export function keepBeams(
  part: RawPart,
  staves: Staff[],
  // The events of each staff's voices, measure by measure, as the staves have
  // them.
  staffVoices: RawEvent[][][][],
): void {
  const hasBeams = part.measures.some((measure) =>
    measure.staves.some((events) => events.some(({ beam }) => beam)),
  )
  if (!hasBeams) return
  part.measures.forEach((measure, index) => {
    const beams = beamsOf(measure)
    staves.forEach((held, staff) => {
      held.measures[index]?.voices.forEach((voice, at) => {
        const raws = staffVoices[staff]?.[index]?.[at] ?? []
        voice.beams = beams
          .filter(({ notes }) => raws.some((raw) => notes.includes(raw)))
          .map(({ notes: _, ...beam }) => beam)
      })
    })
  })
}

// Takes the beams from the measures that add up, once it is known which are
// pickups.
export function dropSpareBeams(score: Score): void {
  const uneven = new Set(unevenMeasures(score))
  for (const staff of score.parts.flatMap(({ staves }) => staves)) {
    staff.measures.forEach(({ voices }, index) => {
      if (uneven.has(index)) return
      for (const voice of voices) delete voice.beams
    })
  }
}

// Each beam of a measure with the notes under it, which can be on two staves.
// One that has no end in the measure is left out.
function beamsOf(measure: RawMeasure): (Beam & { notes: RawEvent[] })[] {
  const byVoice = Object.groupBy(measure.staves.flat(), ({ voice }) => voice)
  return Object.values(byVoice).flatMap((events = []) => {
    const beams: ReturnType<typeof beamsOf> = []
    let open: RawEvent[] = []
    for (const raw of events.toSorted((a, b) => a.start - b.start)) {
      if (isRest(raw.event)) continue
      const goesOn = raw.beam !== 'begin' && raw.beam && open.length > 0
      open = goesOn ? [...open, raw] : raw.beam === 'begin' ? [raw] : []
      const [first] = open
      if (raw.beam !== 'end' || !first) continue
      const from = Math.round(first.start)
      beams.push({ from, to: Math.round(raw.end), notes: open })
      open = []
    }
    return beams
  })
}
