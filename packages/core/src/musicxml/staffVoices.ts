// Which voices a staff has, measure by measure. A file's voice numbers are
// the part's own, and a program that reads a page may start a voice for a
// stray sign or go on with the other hand's where it missed a rest, so the
// voices are told by what is printed:
//
// 1. Voices with nothing printed at the same time are one.
// 2. A voice of nothing but rests beside another is none.
// 3. The voice with its stems up is the first, or where the file gives no
//    stems, the one with all its notes higher.

import { MAX_VOICES } from '../write.ts'
import { isAllHigher } from '../tidyVoices.ts'
import type { RawEvent, RawPart } from './rawPart.ts'
import type { Reporter } from './report.ts'

export function keptVoices(
  part: RawPart,
  staff: number,
  reporter: Reporter,
): RawEvent[][][] {
  const inFile = part.measures.map(({ staves }) => staves[staff] ?? [])
  const order = [...new Set(inFile.flat().map(({ voice }) => voice))]
  return inFile.map((events, index) => {
    const voices = joined(
      order
        .map((voice) => events.filter((raw) => raw.voice === voice))
        .filter((voice) => voice.length > 0),
      index,
      reporter,
    )
    const sounding = voices.filter((voice) => countNotes(voice) > 0)
    const choice = sounding.length > 0 ? sounding : voices.slice(0, 1)
    if (choice.length < voices.length) {
      reporter.tidied('Rests of a voice with no notes, taken off', index)
    }
    const lost = countNotes(choice.slice(MAX_VOICES).flat())
    if (lost > 0) {
      reporter.dropped(
        'Notes in a third or later voice of a staff',
        index,
        lost,
      )
    }
    const [first, second] = choice
    if (!first || !second) return choice
    if (!isUpper(second, first)) return [first, second]
    reporter.tidied('Voices whose lower one came first, changed round', index)
    return [second, first]
  })
}

function countNotes(events: RawEvent[]): number {
  return events.reduce((total, raw) => total + raw.event.notes.length, 0)
}

// Puts the voices together that never have anything printed at the same time.
// Rests that are not printed only fill a voice up, and give way.
function joined(
  voices: RawEvent[][],
  index: number,
  reporter: Reporter,
): RawEvent[][] {
  const apart: RawEvent[][] = []
  for (const voice of voices) {
    const printed = voice.filter((raw) => !raw.isHidden)
    const place = apart.findIndex((other) =>
      other.every(
        (raw) => raw.isHidden || !printed.some((one) => overlap(raw, one)),
      ),
    )
    const other = apart[place]?.filter((raw) => !raw.isHidden)
    if (!other) {
      apart.push(voice)
    } else if (printed.length > 0) {
      apart[place] = [...other, ...printed].toSorted(
        (a, b) => a.start - b.start,
      )
      if (other.length > 0) {
        reporter.tidied('Voices that take turns, now one voice', index)
      }
    }
  }
  return apart
}

// Whether two events have time in common. A tick is far shorter than any
// note, so this only forgives rounding.
function overlap(a: RawEvent, b: RawEvent): boolean {
  return a.start < b.end - 1 && b.start < a.end - 1
}

function isUpper(voice: RawEvent[], other: RawEvent[]): boolean {
  const stemsOf = (events: RawEvent[]) =>
    new Set(events.flatMap(({ stem }) => stem ?? []))
  const own = stemsOf(voice)
  const others = stemsOf(other)
  if (own.size === 0 && others.size === 0) {
    return isAllHigher(
      voice.map(({ event }) => event),
      other.map(({ event }) => event),
    )
  }
  return !own.has('down') && !others.has('up')
}
