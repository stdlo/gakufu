// Makes the model's staves from a part as it was read: at most two voices
// to a staff, with no gaps, and dynamics, chord symbols, and slurs on the
// events they belong to. Pedals are left to be put on them, since the voices
// may still be filled up with rests.

import {
  MAX_VOICES,
  fermataSide,
  fingerSide,
  handOf,
  isRest,
  pluckSide,
  voicesIn,
  type Clef,
  type Event,
  type Hairpin,
  type Hand,
  type Staff,
  type StaffMeasure,
  type TimeSignature,
} from '../model.ts'
import { isSungAt } from '../sungPlaces.ts'
import { durationTicks } from '../ticks.ts'
import { endClef, setClefChanges } from '../clefs.ts'
import { gapRests, restsToWholeTuplet, unprinted } from '../fill.ts'
import { tiedPieces } from '../write.ts'
import { octaveLinesOf } from './assembleOctaveLines.ts'
import { keepBeams } from './keepBeams.ts'
import {
  inOrder,
  type Marking,
  type RawEvent,
  type RawMeasure,
  type RawPart,
  type RawSlur,
} from './rawPart.ts'
import { attachLegatos } from './readLegato.ts'
import { putSlashesOnBeats } from './readSlash.ts'
import type { Reporter } from './report.ts'
import { keptVoices } from './staffVoices.ts'

export const FILLED_GAPS = 'Empty time in a voice, now rests'

// `startClefs` has the clef each staff is in until the part gives one.
export function assembleStaves(
  part: RawPart,
  startClefs: Clef[],
  reporter: Reporter,
): { staves: Staff[]; pedals: RawPedal[] } {
  putSlashesOnBeats(part, reporter)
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
  staffVoices.forEach((measures) => holdSyllables(part, measures))
  staffVoices.forEach((measures, staff) => {
    attachHairpins(part, measures, staff, reporter)
  })
  const staves = startClefs.map((startClef, staff): Staff => {
    const voices = staffVoices[staff] ?? []
    let clef = startClef
    let time: TimeSignature = { beats: 4, beatType: 4 }
    const measures = part.measures.map((measure, index): StaffMeasure => {
      const clefs = measure.clefs
        .filter((given) => given.staff === staff)
        .map(({ tick, clef }) => ({ at: Math.round(tick), clef }))
        .toSorted((a, b) => a.at - b.at)
      clef = clefs.findLast(({ at }) => at === 0)?.clef ?? clef
      time = measure.meta.time ?? time
      const written = (voices[index] ?? []).map((events, voice) => ({
        events: writeVoice(events, index, time, voice > 0, reporter),
      }))
      const assembled: StaffMeasure = {
        clef,
        voices: written.length > 0 ? written : [{ events: [] }],
      }
      setClefChanges(
        assembled,
        clefs.filter(({ at }) => at > 0),
      )
      clef = endClef(assembled)
      return assembled
    })
    return { measures }
  })
  staves.forEach(({ measures }, staff) => {
    const hand = handOf({ staves }, staff)
    for (const measure of measures) keepOtherSides(measure, hand)
  })
  octaveLinesOf(part, staves, reporter).forEach((octaveLines, staff) => {
    const held = staves[staff]
    if (held && octaveLines.length > 0) held.octaveLines = octaveLines
  })
  keepBeams(part, staves, staffVoices)
  return { staves, pedals: pedalsOf(part, staffVoices) }
}

// A finger's number, a plucking finger's letter, and a fermata have a side of
// their own by their staff and voice, and the model says a side only where
// the page has the other.
function keepOtherSides(measure: StaffMeasure, hand: Hand): void {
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
          ofFinger !== fingerSide(note, { hand, voice, voices })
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

const MARKING_NAMES: Record<Marking['field'], string> = {
  dynamic: 'Dynamics',
  chordSymbol: 'Chord symbols',
  words: 'Words',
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
    const own = voices.filter((voice) =>
      voice.some((raw) => raw.voice === marking.voice),
    )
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
  else if (marking.field === 'chordSymbol') event.chordSymbol = marking.value
  else {
    event.words = marking.value
    if (marking.below) event.wordsBelow = true
  }
}

// Puts a guitar's hammer-ons, pull-offs, and slides on their notes, and gives
// back the slurs that are not only theirs.
function ownSlurs(part: RawPart, staffVoices: RawEvent[][][][]): RawSlur[] {
  return staffVoices.reduce((left, measures) => {
    const lines = Array.from({ length: MAX_VOICES }, (_, voice) =>
      measures.flatMap((voices) => voices[voice] ?? []),
    )
    return lines.reduce(
      (slurs, line) => attachLegatos(part.legatos, line, slurs),
      left,
    )
  }, part.slurs)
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
  const slurs = ownSlurs(part, staffVoices).toSorted(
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

// Says on each syllable the file holds how many of the notes after its own it
// is held over: up to the note the file ends its line on, or the verse's next
// syllable. Where the file names no end, a rest ends it too.
function holdSyllables(part: RawPart, measures: RawEvent[][][]): void {
  for (let voice = 0; voice < MAX_VOICES; voice += 1) {
    const line = measures.flatMap((voices) => voices[voice] ?? [])
    const indexes = new Map(line.map((raw, index) => [raw, index]))
    for (const { from, verse, to } of part.holds) {
      const start = indexes.get(from)
      const lyric = from.event.lyrics?.find((sung) => sung.verse === verse)
      if (start === undefined || !lyric) continue
      let heldOver = 0
      for (let index = start + 1; index < line.length; index += 1) {
        const raw = line[index]
        if (!raw) break
        const { event } = raw
        if (isSungAt(line[index - 1]?.event, event)) {
          if (event.lyrics?.some((sung) => sung.verse === verse)) break
          heldOver += 1
        } else if (isRest(event) && !to) break
        if (raw === to) break
      }
      if (heldOver > 0) lyric.heldOver = heldOver
    }
  }
}

// A hairpin whose start is read and whose stop is still to come: the voice of
// its staff it is in, and which of that voice's events it starts on.
type OpenHairpin = {
  voice: number
  from: number
  measure: number
  hairpin: Hairpin
}

// Puts each hairpin of one staff on the events it runs from and to. It starts
// on the event at its place, or the next one of the measure, in the voice the
// file names or else the first. It ends on the last event of that voice that
// has started when the file stops it, since the model ends one where an event
// does.
function attachHairpins(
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
  const open = new Map<string, OpenHairpin>()
  // For each voice, the last event one ends on.
  const lastEnd = new Map<number, number>()
  const dropped = (measure: number, why: string) => {
    reporter.dropped(`Crescendo and diminuendo hairpins that ${why}`, measure)
  }
  const finish = (one: OpenHairpin, to: number) => {
    const line = lines[one.voice] ?? []
    const first = line[one.from]?.raw.event
    const last = line[to]?.raw.event
    if (!first || !last || to < one.from) {
      dropped(one.measure, 'end before their first note')
    } else if (one.from <= (lastEnd.get(one.voice) ?? -1)) {
      dropped(one.measure, 'overlap another')
    } else {
      first.hairpinStart = one.hairpin
      last.hairpinEnd = true
      lastEnd.set(one.voice, to)
    }
  }
  for (const mark of inOrder(part, 'hairpins')) {
    if (mark.staff !== staff) continue
    const running = open.get(mark.number)
    open.delete(mark.number)
    if (mark.type === 'stop') {
      if (!running) continue
      const hasStarted = (at: { raw: RawEvent; measure: number }) =>
        at.measure < mark.measure ||
        (at.measure === mark.measure && at.raw.start < mark.tick - 1)
      finish(running, (lines[running.voice] ?? []).findLastIndex(hasStarted))
      continue
    }
    if (running) dropped(running.measure, 'miss an end')
    const isHere = (at: { raw: RawEvent; measure: number }) =>
      at.measure === mark.measure && at.raw.start > mark.tick - 1
    const own = lines.findIndex((line) =>
      line.some((at) => isHere(at) && at.raw.voice === mark.voice),
    )
    const voice = own >= 0 ? own : lines.findIndex((line) => line.some(isHere))
    const from = (lines[voice] ?? []).findIndex(isHere)
    const { measure, hairpin } = mark
    if (from < 0) dropped(measure, 'have no note to start on')
    else open.set(mark.number, { voice, from, measure, hairpin })
  }
  // One with no stop has no length to give it.
  for (const { measure } of open.values()) dropped(measure, 'miss an end')
}

// A pedal from one place of the file to another, or to the end when it has no
// stop, as a page that leaves out the last lift means.
export type RawPedal = {
  staff: number
  // Which of its staff's voices the file names, if it names one.
  voice: number | undefined
  down: { measure: number; tick: number }
  up: { measure: number; tick: number } | undefined
}

// The pedals of a piano, whichever staves the file has their ends on: it has
// one. A file may leave out where the foot lifts before it goes down again,
// and may say one pedal on both staves.
function pedalsOf(part: RawPart, staffVoices: RawEvent[][][][]): RawPedal[] {
  const pedals: RawPedal[] = []
  let open: RawPedal | undefined
  for (const { staff, measure, tick, voice, type } of inOrder(part, 'pedals')) {
    const here = { measure, tick }
    const isSaidAgain =
      open?.down.measure === measure && Math.abs(open.down.tick - tick) < 1
    if (isSaidAgain) continue
    if (open) open.up = here
    open = undefined
    if (type === 'stop') continue
    const named = staffVoices[staff]?.[measure]?.findIndex((events) =>
      events.some((raw) => raw.voice === voice),
    )
    open = {
      staff,
      voice: named === -1 ? undefined : named,
      down: here,
      up: undefined,
    }
    pedals.push(open)
  }
  return pedals
}

// The events of one voice of a measure. Time the file leaves empty before a
// note becomes rests in the first voice, whose rests show the beats, and
// rests that are not printed in a voice after it, which reads as the file
// does.
function writeVoice(
  raws: RawEvent[],
  measure: number,
  time: TimeSignature,
  isLaterVoice: boolean,
  reporter: Reporter,
): Event[] {
  const events: Event[] = []
  let end = 0
  let tick = 0
  for (const raw of raws) {
    const tuplet = raw.event.duration.tuplet ?? events.at(-1)?.duration.tuplet
    const gap = gapRests(tick, Math.round(raw.start - end), time, tuplet)
    const rests = isLaterVoice ? gap.map(unprinted) : gap
    if (rests.length > 0 && !isLaterVoice) {
      reporter.changed(FILLED_GAPS, measure)
    }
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
  return isLaterVoice
    ? [...events, ...restsToWholeTuplet(events, time).map(unprinted)]
    : events
}
