// The beams of a file, kept in the measures that are too long for their time.
// A page that prints no figure over a group of three or six leaves its beam to
// say that the notes are one, and with the beam it can be told which they are.

import type { Beam, Staff, TimeSignature } from '../model.ts'
import { measureTicks, voiceTicks } from '../ticks.ts'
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
  let time: TimeSignature = { beats: 4, beatType: 4 }
  part.measures.forEach((measure, index) => {
    time = measure.meta.time ?? time
    const whole = measureTicks(time)
    const written = staves.map((staff) => staff.measures[index]?.voices ?? [])
    if (written.flat().every((voice) => voiceTicks(voice) <= whole)) return
    const beams = beamsOf(measure)
    written.forEach((voices, staff) => {
      voices.forEach((voice, at) => {
        const raws = staffVoices[staff]?.[index]?.[at] ?? []
        voice.beams = beams
          .filter(({ notes }) => raws.some((raw) => notes.includes(raw)))
          .map(({ notes: _, ...beam }) => beam)
      })
    })
  })
}

// Each beam of a measure with the notes under it, which can be on two staves.
// One that has no end in the measure is left out.
function beamsOf(measure: RawMeasure): (Beam & { notes: RawEvent[] })[] {
  const byVoice = Object.groupBy(measure.staves.flat(), ({ voice }) => voice)
  return Object.values(byVoice).flatMap((events = []) => {
    const beams: ReturnType<typeof beamsOf> = []
    let open: RawEvent[] = []
    for (const raw of events.toSorted((a, b) => a.start - b.start)) {
      if (raw.event.notes.length === 0) continue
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
