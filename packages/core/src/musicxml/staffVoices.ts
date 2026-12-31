// Which voices a staff has, measure by measure. A file's voice numbers are
// the part's own, and a program that reads a page may start a voice for a
// stray sign or go on with the other hand's where it missed a rest, so the
// voices are told by what is printed:
//
// 1. Voices with nothing printed at the same time are one.
// 2. A voice of nothing but rests beside another is none, unless a rest has a
//    mark.
// 3. The voice with its stems up is the first, or where the file says nothing
//    of stems, the one with all its notes higher.
//
// A rest that the file does not show is time the second voice leaves empty.
// The first voice shows its rests, so there it is printed.

import { soundingVoices } from '../joinVoices.ts'
import { hasMarks } from '../model.ts'
import { midiNumber } from '../pitch.ts'
import { MAX_VOICES } from '../write.ts'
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
    const sounding = soundingVoices(voices, (raws) =>
      raws.map(({ event }) => event),
    )
    if (sounding.length < voices.length) {
      reporter.tidied('Rests of a voice with no notes, taken off', index)
    }
    // Of too many, those with notes are kept before one with only a mark.
    const [playing, marked] = [
      sounding.filter((voice) => countNotes(voice) > 0),
      sounding.filter((voice) => countNotes(voice) === 0),
    ]
    const choice =
      sounding.length > MAX_VOICES ? [...playing, ...marked] : sounding
    if (sounding.length > MAX_VOICES && marked.length > 0) {
      reporter.dropped('Marks on the rests of a third or later voice', index)
    }
    const lost = countNotes(choice.slice(MAX_VOICES).flat())
    if (lost > 0) {
      reporter.lostNotes(
        'Notes in a third or later voice of a staff',
        index,
        lost,
      )
    }
    const [first, second] = choice
    if (!first || !second) return choice
    if (!isUpper(second, first)) return [first, second.filter(isPrinted)]
    reporter.tidied('Voices whose lower one came first, changed round', index)
    return [second, first.filter(isPrinted)]
  })
}

// How many notes these events have, a slash being one.
function countNotes(events: RawEvent[]): number {
  return events.reduce(
    (total, { event }) => total + (event.slash ? 1 : event.notes.length),
    0,
  )
}

// Puts the voices together that never have anything printed at the same time.
// Rests that are not printed, nor any mark on them, only fill a voice up and
// give way.
function joined(
  voices: RawEvent[][],
  index: number,
  reporter: Reporter,
): RawEvent[][] {
  const apart: RawEvent[][] = []
  for (const voice of voices) {
    const printed = voice.filter(isPrinted)
    const place = apart.findIndex(
      (other) =>
        !other
          .filter(isPrinted)
          .some((raw) => printed.some((one) => overlap(raw, one))),
    )
    const other = apart[place]?.filter(isPrinted)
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

function isPrinted({ isHidden, event }: RawEvent): boolean {
  return !isHidden || hasMarks(event)
}

// Whether two events have time in common. A tick is far shorter than any
// note, so this only forgives rounding.
function overlap(a: RawEvent, b: RawEvent): boolean {
  return a.start < b.end - 1 && b.start < a.end - 1
}

// Whether a voice stands over another by which way their stems point, or by
// their notes where the file says of neither.
function isUpper(voice: RawEvent[], other: RawEvent[]): boolean {
  const stemsOf = (raws: RawEvent[]) =>
    new Set(raws.flatMap(({ stem }) => stem ?? []))
  const [own, others] = [stemsOf(voice), stemsOf(other)]
  if (own.size === 0 && others.size === 0) return isAllHigher(voice, other)
  if (own.has('down') || others.has('up')) return false
  return countNotes(voice) > 0 && (own.has('up') || others.has('down'))
}

function isAllHigher(voice: RawEvent[], other: RawEvent[]): boolean {
  const pitches = (raws: RawEvent[]) =>
    raws.flatMap(({ event }) => event.notes.map(midiNumber))
  const [own, others] = [pitches(voice), pitches(other)]
  if (own.length === 0 || others.length === 0) return false
  return Math.min(...own) > Math.max(...others)
}
