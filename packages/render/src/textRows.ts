// The rows of text over and under a measure of one staff, each shared by the
// voices of the staff. VexFlow keeps apart only what is in one voice of its
// own, so what the staff's voices write on a row is put in one.

import { durationTicks, eventStarts, type StaffMeasure } from '@gakufu/core'
import { Fraction, GhostNote, type Note } from 'vexflow/bravura'

// The time a text takes among those of its row, as VexFlow is given it.
export type TextTime = { duration: string; durationOverride: Fraction }

// The texts of a row: of each voice of the staff, the one at each of its
// events, where it has one.
export type TextRow = (Note | undefined)[][]

const WHOLE = durationTicks({ base: 'whole', dots: 0 })

function textTime(ticks: number): TextTime {
  return { duration: 'q', durationOverride: new Fraction(ticks, WHOLE) }
}

// When the events of a measure start, in any of its voices, and when the last
// of them ends.
function timesIn({ voices }: StaffMeasure): number[] {
  const times = voices
    .filter(({ events }) => events.length > 0)
    .flatMap(eventStarts)
  return [...new Set(times)].toSorted((a, b) => a - b)
}

// How long a text at each event of each voice takes: until the next event of
// any voice.
export function textTimes(measure: StaffMeasure): TextTime[][] {
  const times = timesIn(measure)
  return measure.voices.map((voice) =>
    eventStarts(voice)
      .slice(0, -1)
      .map((start) => {
        const next = times[times.indexOf(start) + 1] ?? start
        return textTime(next - start)
      }),
  )
}

// A row as the notes of voices that keep its room: of one voice, or of as many
// as there are texts at one time. Where there is no text is an invisible note.
export function notesOfRow(measure: StaffMeasure, row: TextRow): Note[][] {
  const at = new Map<number, Note[]>()
  measure.voices.forEach((voice, index) => {
    const starts = eventStarts(voice)
    row[index]?.forEach((text, event) => {
      const start = starts[event]
      if (!text || start === undefined) return
      at.set(start, [...(at.get(start) ?? []), text])
    })
  })
  const times = timesIn(measure)
  const count = Math.max(0, ...[...at.values()].map(({ length }) => length))
  return Array.from({ length: count }, (_, layer) =>
    times.slice(0, -1).map((start, index) => {
      const next = times[index + 1] ?? start
      return at.get(start)?.[layer] ?? new GhostNote(textTime(next - start))
    }),
  )
}
