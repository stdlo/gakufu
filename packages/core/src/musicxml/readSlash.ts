// Reads slashes. A file says them in one of two ways: a stretch of a staff is
// in slash notation, whatever is written there, or a note has a slash for its
// head.

import type { NoteValue, Slash, TimeSignature } from '../model.ts'
import { beatOf, durationTicks } from '../ticks.ts'
import type { MeasureReader, PartReader, RawEvent, RawPart } from './rawPart.ts'
import { voiceOf } from './readGrace.ts'
import { hasChild } from './readValues.ts'
import type { Reporter } from './report.ts'
import { childrenNamed, childText, toNumber, type XmlElement } from './xml.ts'

// The slash notation a staff is in, and the voices that keep their notes.
export type SlashStyle = { slash: Slash; exceptVoices: string[] }

// Reads where slash notation starts or stops: on one staff, or with none
// named on all of the part's.
export function readSlashStyle(
  part: PartReader,
  style: XmlElement,
  mark: XmlElement,
): void {
  const named = toNumber(style.attributes['number'])
  part.staffNumbers.forEach((number, staff) => {
    if (named !== undefined && named !== number) return
    if (mark.attributes['type'] === 'stop') {
      part.slashStyles.delete(staff)
      return
    }
    part.slashStyles.set(staff, {
      slash: mark.attributes['use-stems'] === 'yes' ? 'rhythm' : 'beat',
      exceptVoices: childrenNamed(mark, 'except-voice').map(({ text }) =>
        text.trim(),
      ),
    })
  })
}

// The slash a note or a rest is printed as, if it is one. Where there is a
// slash on each beat a rest is under them too, and among slashes on a written
// rhythm it is a rest. A whole note has no stem on either kind.
export function slashOf(
  { part }: MeasureReader,
  staff: number,
  note: XmlElement,
): Slash | undefined {
  const isWrittenRest = hasChild(note, 'rest')
  const style = part.slashStyles.get(staff)
  if (style && !style.exceptVoices.includes(voiceOf(note))) {
    return isWrittenRest && style.slash === 'rhythm' ? undefined : style.slash
  }
  if (isWrittenRest || childText(note, 'notehead') !== 'slash') return undefined
  const isStemless =
    childText(note, 'stem') === 'none' && childText(note, 'type') !== 'whole'
  return isStemless ? 'beat' : 'rhythm'
}

// Reports the syllables of notes that slashes on beats stand for and that are
// on none of the slashes.
export function reportSyllables(
  reporter: Reporter,
  measure: number,
  count: number,
): void {
  if (count > 0) {
    reporter.dropped('Syllables under slashes on the beat', measure, count)
  }
}

// Whether a slash on a beat is in a staff's measure already where another
// voice has one: a line of them stands for every voice under it.
export function isSlashedThere(
  events: RawEvent[],
  voice: string,
  start: number,
): boolean {
  return events.some(
    (raw) =>
      raw.voice !== voice &&
      raw.event.slash === 'beat' &&
      raw.start - 1 < start &&
      start < raw.end - 1,
  )
}

// Puts a slash on each beat of the notes and rests that are written under
// them, whatever their lengths. Those that start on a beat are its slash, so
// what a slur or a syllable names is still there. The syllables of the others
// are reported.
export function putSlashesOnBeats(part: RawPart, reporter: Reporter): void {
  let time: TimeSignature = { beats: 4, beatType: 4 }
  part.measures.forEach((measure, index) => {
    time = measure.meta.time ?? time
    const beat = beatOf(time)
    measure.staves = measure.staves.map((events) => {
      const voices = Map.groupBy(events, ({ voice }) => voice)
      return [...voices.values()].flatMap((voice) => {
        const kept = runsOfSlashes(voice).flatMap((run) => onBeats(run, beat))
        const lost = countSyllables(voice) - countSyllables(kept)
        reportSyllables(reporter, index, lost)
        return kept
      })
    })
  })
}

function countSyllables(events: RawEvent[]): number {
  return events.reduce(
    (total, { event }) => total + (event.lyrics?.length ?? 0),
    0,
  )
}

// The events of a voice, with the slashes on beats that follow one another
// in one run and everything else alone.
function runsOfSlashes(voice: RawEvent[]): RawEvent[][] {
  const runs: RawEvent[][] = []
  for (const raw of voice) {
    const run = runs.at(-1)
    const before = run?.at(-1)
    const goesOn =
      raw.event.slash === 'beat' &&
      before?.event.slash === 'beat' &&
      Math.round(before.end) === Math.round(raw.start)
    if (run && goesOn) run.push(raw)
    else runs.push([raw])
  }
  return runs
}

// A run that does not take whole beats is left as it is written.
function onBeats(run: RawEvent[], beat: NoteValue): RawEvent[] {
  const [first] = run
  const last = run.at(-1)
  if (!first || !last || first.event.slash !== 'beat') return run
  const ticks = durationTicks(beat)
  const start = Math.round(first.start)
  const beats = (Math.round(last.end) - start) / ticks
  if (start % ticks !== 0 || !Number.isInteger(beats)) return run
  return Array.from({ length: beats }, (_, index) => {
    const at = start + index * ticks
    const slash = run.find((raw) => Math.round(raw.start) === at) ?? {
      ...first,
      start: at,
      event: { duration: beat, notes: [], slash: 'beat' },
    }
    slash.end = at + ticks
    slash.event.duration = { ...beat }
    slash.durations = [slash.event.duration]
    return slash
  })
}
