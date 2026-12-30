// The hammer-ons, pull-offs, and slides of a guitar's part in a MusicXML
// file: which notes lead to the next, and which of the file's slurs are only
// theirs.

import type { Legato, Note } from '../model.ts'
import { midiNumber } from '../pitch.ts'
import type { MeasureReader, RawEvent, RawSlur } from './rawPart.ts'
import type { XmlElement } from './xml.ts'

// A hammer-on, a pull-off, or a slide from a note on. MuseScore has one over
// a whole group of notes, as a slur is, and then it is said on no one note of
// a chord. `to` is where the file ends it, and undefined where it says no end.
export type RawLegato = {
  legato: Legato
  from: RawEvent
  note: Note | undefined
  to: RawEvent | undefined
}

const LEGATO_NAMES: Record<string, Legato> = {
  'hammer-on': 'hammerOn',
  'pull-off': 'pullOff',
  slide: 'slide',
}

// Reads a mark that is one of these, on a note or on its whole chord. Gives
// back whether it was.
export function readLegato(
  { part }: MeasureReader,
  mark: XmlElement,
  raw: RawEvent,
  note: Note | undefined,
): boolean {
  const legato = LEGATO_NAMES[mark.name]
  if (part.instrument !== 'guitar' || !legato) return false
  const { type, number = '1' } = mark.attributes
  const key = `${raw.voice} ${mark.name} ${number}`
  if (type === 'stop') {
    const open = part.openLegatos.get(key)
    if (open) open.to = raw
    part.openLegatos.delete(key)
    return true
  }
  const started = { legato, from: raw, note, to: undefined }
  part.legatos.push(started)
  part.openLegatos.set(key, started)
  return true
}

const SLIDES_OF_ITS_OWN: Record<string, Pick<Note, 'slideIn' | 'slideOut'>> = {
  scoop: { slideIn: 'up' },
  plop: { slideIn: 'down' },
  doit: { slideOut: 'up' },
  falloff: { slideOut: 'down' },
}

// Reads a slide into a guitar's note from none, or off it to none. Gives back
// whether the mark was one.
export function readSlideOfItsOwn(
  { part }: MeasureReader,
  mark: XmlElement,
  note: Note,
): boolean {
  const slide = SLIDES_OF_ITS_OWN[mark.name]
  if (part.instrument !== 'guitar' || !slide) return false
  Object.assign(note, slide)
  return true
}

// The notes of an event that go on to another pitch in the next: all but
// those the next event has too.
function changingNotes(event: RawEvent, next: RawEvent | undefined): Note[] {
  const kept = next?.event.notes.map(midiNumber) ?? []
  return event.event.notes.filter((note) => !kept.includes(midiNumber(note)))
}

// Puts what was read on the notes of one voice, in their order, and gives back
// the slurs that are the music's own. A slur over nothing but notes that lead
// from one to the next is how print draws them, and is not another. A slide
// with no slur over it is one to a note that is plucked again, which is what a
// glissando is.
export function attachLegatos(
  legatos: RawLegato[],
  line: RawEvent[],
  slurs: RawSlur[],
): RawSlur[] {
  if (legatos.length === 0) return slurs
  const indexes = new Map(line.map((raw, index) => [raw, index]))
  const indexOf = (raw: RawEvent | undefined) => raw && indexes.get(raw)
  const spans = slurs.map((slur) => ({
    slur,
    from: indexOf(slur.from),
    to: indexOf(slur.to),
  }))
  const isSlurred = (index: number) =>
    spans.some(
      ({ from, to }) =>
        from !== undefined && to !== undefined && from <= index && index < to,
    )
  const leading = new Set<number>()
  for (const { legato, from, note, to } of legatos) {
    const first = indexOf(from)
    if (first === undefined) continue
    if (legato === 'slide' && !isSlurred(first)) {
      from.event.glissando = 'straight'
      continue
    }
    const last = Math.max(first + 1, indexOf(to) ?? 0)
    line.slice(first, last).forEach((raw, offset) => {
      const notes =
        note && offset === 0
          ? [note]
          : changingNotes(raw, line[first + offset + 1])
      for (const one of notes) {
        one.legato ??= legato
        delete one.slideOut
      }
      leading.add(first + offset)
    })
  }
  return spans
    .filter(
      ({ from, to }) =>
        from === undefined ||
        to === undefined ||
        from >= to ||
        line.slice(from, to).some((_, offset) => !leading.has(from + offset)),
    )
    .map(({ slur }) => slur)
}
