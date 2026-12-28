// Makes the model's staves from a part as it was read: at most two voices
// to a staff, with no gaps, and dynamics, chord symbols, and slurs on the
// events they belong to.

import {
  fermataSide,
  fingerSide,
  pluckSide,
  voicesIn,
  type Clef,
  type Event,
  type Hairpin,
  type Staff,
  type StaffMeasure,
  type TimeSignature,
  type Tuplet,
} from '../model.ts'
import { durationTicks } from '../ticks.ts'
import { fillerRests, MAX_VOICES, tiedPieces } from '../write.ts'
import type {
  Marking,
  RawEvent,
  RawMeasure,
  RawPart,
  RunMark,
} from './rawPart.ts'
import type { Reporter } from './report.ts'

export const FILLED_GAPS = 'Empty time in a voice, now rests'

// `startClefs` has the clef each staff is in until the part gives one.
export function assembleStaves(
  part: RawPart,
  startClefs: Clef[],
  reporter: Reporter,
): Staff[] {
  const staffVoices = startClefs.map((_, staff) =>
    keptVoices(part, staff, reporter),
  )
  part.measures.forEach((measure, index) => {
    attachMarkings(
      measure,
      staffVoices.map((voices) => voices[index] ?? []),
      index,
      reporter,
    )
  })
  attachSlurs(part, staffVoices, reporter)
  staffVoices.forEach((measures, staff) => {
    attachRuns(part, measures, staff, reporter)
  })
  return startClefs.map((startClef, staff) => {
    const voices = staffVoices[staff] ?? []
    let clef = startClef
    let time: TimeSignature = { beats: 4, beatType: 4 }
    const measures = part.measures.map((measure, index): StaffMeasure => {
      clef = measure.clefs[staff] ?? clef
      time = measure.meta.time ?? time
      const written = (voices[index] ?? []).map((events) => ({
        events: writeVoice(events, index, time, reporter),
      }))
      const assembled = {
        clef,
        voices: written.length > 0 ? written : [{ events: [] }],
      }
      keepOtherSides(assembled, staff)
      return assembled
    })
    return { measures }
  })
}

// A finger's number, a plucking finger's letter, and a fermata have a side of
// their own by their staff and voice, and the model says a side only where
// the page has the other.
function keepOtherSides(measure: StaffMeasure, staff: number): void {
  const voices = voicesIn(measure)
  measure.voices.forEach(({ events }, voice) => {
    for (const event of events) {
      const side = event.fermataSide
      delete event.fermataSide
      if (side && side !== fermataSide(event, voice)) event.fermataSide = side
      for (const note of event.notes) {
        const { fingerSide: ofFinger, pluckSide: ofPluck } = note
        delete note.fingerSide
        delete note.pluckSide
        if (
          ofFinger &&
          ofFinger !== fingerSide(note, { staff, voice, voices })
        ) {
          note.fingerSide = ofFinger
        }
        if (ofPluck && ofPluck !== pluckSide(note, voice)) {
          note.pluckSide = ofPluck
        }
      }
    }
  })
}

// The voices of one staff that are kept, measure by measure. The voices
// of the file have numbers of the part's own; on the staff they are in
// the order they first appear in.
function keptVoices(
  part: RawPart,
  staff: number,
  reporter: Reporter,
): RawEvent[][][] {
  const order = [
    ...new Set(
      part.measures.flatMap((measure) =>
        (measure.staves[staff] ?? []).map((raw) => raw.voice),
      ),
    ),
  ]
  return part.measures.map((measure, index) => {
    const events = measure.staves[staff] ?? []
    const present = order
      .map((voice) => events.filter((raw) => raw.voice === voice))
      .filter((voice) => voice.length > 0)
    if (present.length <= MAX_VOICES) return present
    // A voice of nothing but rests gives way to one with notes.
    const sounding = present.filter((voice) => countNotes(voice) > 0)
    const choice = sounding.length > 0 ? sounding : present
    const lost = countNotes(choice.slice(MAX_VOICES).flat())
    if (lost > 0) {
      reporter.dropped(
        'Notes in a third or later voice of a staff',
        index,
        lost,
      )
    }
    return choice.slice(0, MAX_VOICES)
  })
}

function countNotes(events: RawEvent[]): number {
  return events.reduce((total, raw) => total + raw.event.notes.length, 0)
}

const MARKING_NAMES: Record<Marking['field'], string> = {
  dynamic: 'Dynamics',
  chordSymbol: 'Chord symbols',
}

// Puts each marking on the event that starts where it stands, or else on
// the next one of the measure. Those that stand on an event go first, so
// that none of them loses its place to one that has to move.
function attachMarkings(
  measure: RawMeasure,
  staves: RawEvent[][][],
  index: number,
  reporter: Reporter,
): void {
  const moving: Marking[] = []
  for (const marking of measure.markings) {
    const voices = staves[marking.staff] ?? []
    const own = voices.filter((voice) => voice[0]?.voice === marking.voice)
    const here = [...own, ...voices]
      .flat()
      .filter((raw) => Math.abs(raw.start - marking.tick) < 1)
    const free = here.find((raw) => raw.event[marking.field] === undefined)
    if (free) mark(free.event, marking)
    else moving.push(marking)
  }
  for (const marking of moving) {
    const what = MARKING_NAMES[marking.field]
    const later = (staves[marking.staff] ?? [])
      .flat()
      .filter((raw) => raw.start > marking.tick - 1)
      .toSorted((a, b) => a.start - b.start)
    const [next] = later
    const isTaken = later.some(
      (raw) =>
        raw.start - (next?.start ?? 0) < 1 &&
        raw.event[marking.field] !== undefined,
    )
    if (next && !isTaken) {
      mark(next.event, marking)
      reporter.changed(`${what} between notes, now on the next note`, index)
    } else {
      reporter.dropped(`${what} with no note of their own`, index)
    }
  }
}

function mark(event: Event, marking: Marking): void {
  if (marking.field === 'dynamic') event.dynamic = marking.value
  else event.chordSymbol = marking.value
}

// The model says only where slurs start and end in a voice, so it holds
// slurs that follow one another in one voice, and no others.
function attachSlurs(
  part: RawPart,
  staffVoices: RawEvent[][][][],
  reporter: Reporter,
): void {
  const places = new Map<RawEvent, { line: string; index: number }>()
  staffVoices.forEach((measures, staff) => {
    for (let voice = 0; voice < MAX_VOICES; voice += 1) {
      measures
        .flatMap((voices) => voices[voice] ?? [])
        .forEach((raw, index) => {
          places.set(raw, { line: `${staff} ${voice}`, index })
        })
    }
  })
  const lastEnd = new Map<string, number>()
  const placeOf = (raw: RawEvent | undefined) => raw && places.get(raw)
  const slurs = part.slurs.toSorted(
    (a, b) =>
      (placeOf(a.from)?.index ?? 0) - (placeOf(b.from)?.index ?? 0) ||
      (placeOf(a.to)?.index ?? 0) - (placeOf(b.to)?.index ?? 0),
  )
  for (const slur of slurs) {
    const from = placeOf(slur.from)
    const to = placeOf(slur.to)
    if (
      !slur.from ||
      !slur.to ||
      !from ||
      !to ||
      from.line !== to.line ||
      from.index >= to.index ||
      from.index < (lastEnd.get(from.line) ?? 0)
    ) {
      reporter.dropped(
        'Slurs that overlap another, cross voices, or miss an end',
        slur.measure,
      )
      continue
    }
    slur.from.event.slurStart = true
    slur.to.event.slurEnd = true
    lastEnd.set(from.line, to.index)
  }
}

const RUN_NAMES: Record<RunMark['run'], string> = {
  pedal: 'Pedal marks',
  hairpin: 'Crescendo and diminuendo hairpins',
}

// A pedal or a hairpin whose start is read and whose stop is still to
// come: the voice of its staff it is in, and which of that voice's events
// it starts on.
type OpenRun = {
  run: RunMark['run']
  voice: number
  from: number
  measure: number
  hairpin?: Hairpin
}

// Puts each pedal and hairpin of one staff on the events it runs from and
// to. It starts on the event at its place, or the next one of the measure,
// in the voice the file names or else the first. It ends on the last event
// of that voice that has started when the file stops it, since the model
// ends one where an event does.
function attachRuns(
  part: RawPart,
  measures: RawEvent[][][],
  staff: number,
  reporter: Reporter,
): void {
  const lines = Array.from({ length: MAX_VOICES }, (_, voice) =>
    measures.flatMap((voices, measure) =>
      (voices[voice] ?? []).map((raw) => ({ raw, measure })),
    ),
  )
  const open = new Map<string, OpenRun>()
  // For each kind and voice, the last event one of the kind ends on.
  const lastEnd = new Map<string, number>()
  const dropped = (run: OpenRun, why: string) => {
    reporter.dropped(`${RUN_NAMES[run.run]} that ${why}`, run.measure)
  }
  const finish = (run: OpenRun, to: number) => {
    const line = lines[run.voice] ?? []
    const first = line[run.from]?.raw.event
    const last = line[to]?.raw.event
    const kind = `${run.run} ${run.voice}`
    if (!first || !last || to < run.from) {
      dropped(run, 'end before their first note')
    } else if (run.from <= (lastEnd.get(kind) ?? -1)) {
      dropped(run, 'overlap another')
    } else {
      if (run.run === 'pedal') first.pedalStart = true
      else if (run.hairpin) first.hairpinStart = run.hairpin
      last[run.run === 'pedal' ? 'pedalEnd' : 'hairpinEnd'] = true
      lastEnd.set(kind, to)
    }
  }
  // In the order of their time, and one that stops before one that starts
  // where it does: a file writes its voices one after another.
  const order = { stop: 0, change: 1, start: 2 }
  const marks = part.measures.flatMap((measure, index) =>
    measure.runs
      .filter((mark) => mark.staff === staff)
      .map((mark) => ({ ...mark, measure: index }))
      .toSorted((a, b) => a.tick - b.tick || order[a.type] - order[b.type]),
  )
  for (const mark of marks) {
    const key = `${mark.run} ${mark.number}`
    const running = open.get(key)
    if (mark.type !== 'start' && running) {
      const hasStarted = (at: { raw: RawEvent; measure: number }) =>
        at.measure < mark.measure ||
        (at.measure === mark.measure && at.raw.start < mark.tick - 1)
      finish(running, (lines[running.voice] ?? []).findLastIndex(hasStarted))
      open.delete(key)
    }
    if (mark.type === 'stop') continue
    if (open.has(key)) dropped({ ...mark, voice: 0, from: 0 }, 'miss an end')
    const isHere = (at: { raw: RawEvent; measure: number }) =>
      at.measure === mark.measure && at.raw.start > mark.tick - 1
    const own = lines.findIndex((line) =>
      line.some((at) => isHere(at) && at.raw.voice === mark.voice),
    )
    const voice = own >= 0 ? own : lines.findIndex((line) => line.some(isHere))
    const from = (lines[voice] ?? []).findIndex(isHere)
    const starting: OpenRun = {
      run: mark.run,
      voice,
      from,
      measure: mark.measure,
    }
    if (mark.run === 'hairpin' && mark.type === 'start') {
      starting.hairpin = mark.hairpin
    }
    if (from < 0) dropped(starting, 'have no note to start on')
    else open.set(key, starting)
  }
  for (const run of open.values()) {
    // A pedal with no stop is held to the end, as a page that leaves out
    // the last lift means. A hairpin with none has no length to give it.
    if (run.run === 'pedal') finish(run, (lines[run.voice] ?? []).length - 1)
    else dropped(run, 'miss an end')
  }
}

function writeVoice(
  raws: RawEvent[],
  measure: number,
  time: TimeSignature,
  reporter: Reporter,
): Event[] {
  const events: Event[] = []
  let end = 0
  let tick = 0
  for (const raw of raws) {
    const tuplet = raw.event.duration.tuplet ?? events.at(-1)?.duration.tuplet
    const rests = gapRests(tick, Math.round(raw.start - end), time, tuplet)
    if (rests.length > 0) reporter.changed(FILLED_GAPS, measure)
    const written = [
      ...rests,
      ...(raw.durations.length > 1
        ? tiedPieces(raw.event, raw.durations, true, true)
        : [raw.event]),
    ]
    for (const event of written) tick += durationTicks(event.duration)
    events.push(...written)
    end = raw.end
  }
  return events
}

// Rests for time a voice leaves empty: plain ones, or where those don't
// fit, ones of the tuplet beside it.
export function gapRests(
  start: number,
  length: number,
  time: TimeSignature,
  tuplet: Tuplet | undefined,
): Event[] {
  const plain = fillerRests(start, length, time, undefined)
  return plain.remainder === 0
    ? plain.rests
    : fillerRests(start, length, time, tuplet).rests
}
