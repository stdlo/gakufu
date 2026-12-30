// Makes the model's octave lines from the starts and stops a part's file has.

import {
  HIGHEST_OCTAVE,
  LOWEST_OCTAVE,
  type OctaveLine,
  type OctaveLineKind,
  type Pitch,
  type Staff,
  type StaffTime,
} from '../model.ts'
import {
  isEarlier,
  OCTAVES_ABOVE_WRITTEN,
  settledTime,
} from '../octaveLines.ts'
import { octaveLineOverNotes, octaveLinesApart } from '../settleOctaveLines.ts'
import { eventStarts } from '../ticks.ts'
import { inOrder, type RawPart } from './rawPart.ts'
import type { Reporter } from './report.ts'

// A time just after one, so that a line up to it takes in the notes that
// start at the first, in this measure or as the first of the next.
function pastNotesAt(staff: Staff, time: StaffTime): StaffTime {
  const { measure, tick } = settledTime(staff, time)
  return { measure, tick: tick + 1 }
}

// The pitches of the notes under a line, the small ones too.
function pitchesUnder(staff: Staff, { from, to }: OctaveLine): Pitch[] {
  return staff.measures
    .slice(from.measure, to.measure + 1)
    .flatMap(({ voices }, index) =>
      voices.flatMap((voice) => {
        const starts = eventStarts(voice)
        return voice.events.flatMap(({ notes, grace }, event) => {
          const measure = from.measure + index
          const time = { measure, tick: starts[event] ?? 0 }
          const isUnder = !isEarlier(time, from) && isEarlier(time, to)
          return isUnder ? [...notes, ...(grace?.pitches ?? [])] : []
        })
      }),
    )
}

// Moves the notes under a line to where they sound, and returns whether it
// could: a note that would sound in an octave no note is written in leaves
// them all as they are. A file that writes the line as the word "8va" has
// them where they are printed.
function soundUnder(staff: Staff, line: OctaveLine): boolean {
  const octaves = OCTAVES_ABOVE_WRITTEN[line.kind]
  const pitches = pitchesUnder(staff, line)
  const fits = pitches.every(({ octave }) => {
    const sounding = octave + octaves
    return sounding >= LOWEST_OCTAVE && sounding <= HIGHEST_OCTAVE
  })
  if (!fits) return false
  for (const pitch of pitches) pitch.octave += octaves
  return true
}

// The octave lines of each staff, each from the time the file starts it at
// the first note after the file starts it up to the end of the last note
// before the file stops it, which is how the model holds one. A stop
// ends the line of its number, on its own staff where two staves have one
// open under the same number, as files that number every line 1 do. One the
// file never stops has no length, and one that starts while its staff has
// another has no place. In a file from a program that stops a line before
// its last note, a line runs over the notes that start where it stops.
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
    isWrittenUnder: boolean
  }[] = []
  const dropped = (measure: number, why: string) => {
    reporter.dropped(`Octave lines that ${why}`, measure)
  }
  // A file that stops a line before its last note starts and stops a line
  // over one note at one time, in that order.
  const marks = part.octaveLinesStopEarly
    ? part.measures.flatMap((raw, measure) =>
        raw.octaveLines
          .map((mark) => ({ ...mark, measure }))
          .toSorted((a, b) => a.tick - b.tick),
      )
    : inOrder(part, 'octaveLines')
  for (const mark of marks) {
    const time = { measure: mark.measure, tick: Math.round(mark.tick) }
    const { staff, number } = mark
    if (mark.type === 'start') {
      if (open.some((line) => line.staff === staff)) {
        dropped(time.measure, 'overlap another')
      } else {
        const isWrittenUnder = mark.isWrittenUnder === true
        open.push({
          kind: mark.kind,
          from: time,
          staff,
          number,
          isWrittenUnder,
        })
      }
      continue
    }
    const numbered = open.filter((line) => line.number === number)
    const stopped = numbered.find((line) => line.staff === staff) ?? numbered[0]
    const held = stopped && staves[stopped.staff]
    if (!stopped || !held) continue
    open.splice(open.indexOf(stopped), 1)
    const { kind, from } = stopped
    const to = part.octaveLinesStopEarly ? pastNotesAt(held, time) : time
    if (!isEarlier(from, to)) {
      dropped(time.measure, 'end before they start')
      continue
    }
    const line = octaveLineOverNotes(held, { kind, from, to })
    if (!line) {
      dropped(from.measure, 'have no note under them')
      continue
    }
    if (stopped.isWrittenUnder && !soundUnder(held, line)) {
      dropped(from.measure, 'take a note past the octaves a score has')
      continue
    }
    lines[stopped.staff]?.push(line)
  }
  for (const { from } of open) dropped(from.measure, 'miss an end')
  return lines.map(octaveLinesApart)
}
