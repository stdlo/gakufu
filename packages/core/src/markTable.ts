// The one table of the marks an event or a note carries. Every field of
// either, besides its pitch and its length, has a row here, and what has to
// know every mark reads the rows: which fields a file may hold and with what
// values, what makes a rest something written, what an edit says it took
// away, which piece of a note cut into tied pieces keeps a mark, and what
// another instrument's part does not take. A new kind of mark is a row
// here, with its own reading, writing, drawing, playing, and command.

import {
  isAlter,
  isLine,
  isObject,
  isOneOf,
  isOptional,
  isPitch,
  isText,
  isWithin,
  LONGEST_TEXT,
  MOST,
  type Json,
} from './fileValues.ts'
import {
  ARPEGGIOS,
  ARTICULATIONS,
  BENT_BY,
  BREAKS,
  DYNAMICS,
  fingersOf,
  GLISSANDOS,
  HAIRPINS,
  LEGATOS,
  MOST_GRACE_NOTES,
  ORNAMENTS,
  PLUCKING_FINGERS,
  SIDES,
  SLASHES,
  SLIDE_WAYS,
  TREMOLO_STROKES,
  type Event,
  type Instrument,
  type Note,
} from './model.ts'

// The marks an edit can take away with what they stood on, by the names
// they are said with.
export const MARK_NAMES = [
  'tie',
  'slur',
  'hairpin',
  'pedal',
  'fermata',
  'dynamic',
  'chord symbol',
  'words',
  'lyric',
  'tremolo',
  'glissando',
] as const
export type MarkName = (typeof MARK_NAMES)[number]

type Mark = {
  // Whether a value a file has for it is one it can have, on the event or
  // the note the file has it on.
  fits: (value: unknown, on: Json, instrument: Instrument) => boolean
  // Of an event cut into tied pieces, the piece that keeps it: the first,
  // where the note is struck, the last, where it ends, or each of them.
  piece: 'first' | 'last' | 'each'
  // The name it is counted by in what an edit took away. A mark that runs
  // from one event to another is counted where it starts.
  counted?: MarkName
  // The one instrument whose part has it.
  only?: Instrument
  // It says how the instrument it was written for plays the note, so the
  // part of another instrument does not take it.
  ofItsInstrument?: true
}

type EventMark = Mark & {
  // A rest that has it is something written, so its measure is not empty.
  written?: true
}

function hasNotes(event: Json): boolean {
  return Array.isArray(event.notes) && event.notes.length > 0
}

const isFlag: Mark['fits'] = (value) => isOptional(value, 'boolean')

export type EventMarkField = Exclude<
  keyof Event,
  'duration' | 'notes' | 'hidden'
>

export const EVENT_MARKS: Record<EventMarkField, EventMark> = {
  slash: {
    fits: (value, event) => !hasNotes(event) && isOneOf(value, SLASHES),
    piece: 'each',
    written: true,
  },
  slashTied: {
    fits: (value, event) => event.slash === 'rhythm' && value === true,
    piece: 'last',
    counted: 'tie',
  },
  articulations: {
    fits: (value) =>
      Array.isArray(value) &&
      value.length <= ARTICULATIONS.length &&
      value.every((mark) => isOneOf(mark, ARTICULATIONS)),
    piece: 'first',
  },
  dynamic: {
    fits: (value) => isOneOf(value, DYNAMICS),
    piece: 'first',
    written: true,
    counted: 'dynamic',
  },
  chordSymbol: {
    fits: (value) => isText(value, LONGEST_TEXT.chordSymbol),
    piece: 'first',
    written: true,
    counted: 'chord symbol',
  },
  words: {
    fits: (value) => isLine(value, LONGEST_TEXT.words),
    piece: 'first',
    written: true,
    counted: 'words',
  },
  wordsBelow: {
    fits: (value, event) => event.words !== undefined && value === true,
    piece: 'first',
  },
  lyrics: {
    fits: (value) =>
      Array.isArray(value) &&
      value.length <= MOST.verse &&
      value.every(
        (lyric) =>
          isObject(lyric) &&
          isWithin(lyric.verse, 1, MOST.verse) &&
          isText(lyric.text, LONGEST_TEXT.lyric) &&
          isOptional(lyric.hyphenAfter, 'boolean') &&
          (lyric.heldOver === undefined ||
            isWithin(lyric.heldOver, 1, MOST.eventsInScore)),
      ),
    piece: 'first',
    written: true,
    counted: 'lyric',
  },
  slurStart: { fits: isFlag, piece: 'first', counted: 'slur' },
  slurEnd: { fits: isFlag, piece: 'last' },
  // Small notes are played before the note is struck, and a rest has none.
  grace: {
    fits: (value, event) =>
      hasNotes(event) &&
      isObject(value) &&
      Array.isArray(value.pitches) &&
      isWithin(value.pitches.length, 1, MOST_GRACE_NOTES) &&
      value.pitches.every(isPitch) &&
      isOptional(value.slashed, 'boolean') &&
      isOptional(value.slurred, 'boolean'),
    piece: 'first',
  },
  // An ornament is played from where the note is struck, and a rest has
  // none. Only a trill has a wavy line.
  ornament: {
    fits: (value, event) =>
      hasNotes(event) &&
      isObject(value) &&
      isOneOf(value.kind, ORNAMENTS) &&
      (value.alter === undefined || isAlter(value.alter)) &&
      isOptional(value.line, 'boolean') &&
      (value.line !== true || value.kind === 'trill'),
    piece: 'first',
  },
  // A chord is spread where it is struck.
  arpeggio: {
    fits: (value, event) => hasNotes(event) && isOneOf(value, ARPEGGIOS),
    piece: 'first',
  },
  // A note that is struck again and again is so for as long as it lasts.
  tremolo: {
    fits: (value, event) => hasNotes(event) && isOneOf(value, TREMOLO_STROKES),
    piece: 'each',
  },
  // What leads to the next note leaves from where this one ends.
  tremoloToNext: {
    fits: (value, event) =>
      hasNotes(event) &&
      event.tremolo === undefined &&
      isOneOf(value, TREMOLO_STROKES),
    piece: 'last',
    counted: 'tremolo',
  },
  glissando: {
    fits: (value, event) => hasNotes(event) && isOneOf(value, GLISSANDOS),
    piece: 'last',
    counted: 'glissando',
  },
  // The sound stops where the note ends.
  breakAfter: {
    fits: (value, event) => hasNotes(event) && isOneOf(value, BREAKS),
    piece: 'last',
  },
  // A note is held where it ends.
  fermata: { fits: isFlag, piece: 'last', written: true, counted: 'fermata' },
  fermataSide: {
    fits: (value, event) => event.fermata === true && isOneOf(value, SIDES),
    piece: 'last',
  },
  hairpinStart: {
    fits: (value) => isOneOf(value, HAIRPINS),
    piece: 'first',
    written: true,
    counted: 'hairpin',
  },
  hairpinEnd: { fits: isFlag, piece: 'last', written: true },
  pedalStart: {
    fits: isFlag,
    piece: 'first',
    written: true,
    counted: 'pedal',
    only: 'piano',
  },
  pedalEnd: { fits: isFlag, piece: 'last', written: true, only: 'piano' },
}

export type NoteMarkField = Exclude<keyof Note, 'step' | 'alter' | 'octave'>

export const NOTE_MARKS: Record<NoteMarkField, Mark> = {
  // Every piece but the last is tied to the next, and the last is tied on
  // as the whole note was.
  tieToNext: { fits: isFlag, piece: 'last', counted: 'tie' },
  inParentheses: { fits: isFlag, piece: 'each' },
  // A note is brought out where it is struck.
  broughtOut: { fits: isFlag, piece: 'first' },
  string: {
    fits: (value) => isWithin(value, 1, MOST.strings),
    piece: 'each',
    ofItsInstrument: true,
  },
  fret: {
    fits: (value) => isWithin(value, 0, MOST.fret),
    piece: 'each',
    ofItsInstrument: true,
  },
  // A note is fingered where it is struck. A recorder's fingering is a
  // chart, so its notes take no finger.
  finger: {
    fits: (value, _, instrument) => isOneOf(value, fingersOf(instrument)),
    piece: 'first',
    ofItsInstrument: true,
  },
  fingerSide: {
    fits: (value, note) => note.finger !== undefined && isOneOf(value, SIDES),
    piece: 'first',
    only: 'piano',
    ofItsInstrument: true,
  },
  fingerCircled: {
    fits: (value, note) => note.finger !== undefined && value === true,
    piece: 'first',
    only: 'piano',
    ofItsInstrument: true,
  },
  pluck: {
    fits: (value) => isOneOf(value, PLUCKING_FINGERS),
    piece: 'first',
    only: 'guitar',
    ofItsInstrument: true,
  },
  pluckSide: {
    fits: (value, note) => note.pluck !== undefined && isOneOf(value, SIDES),
    piece: 'first',
    ofItsInstrument: true,
  },
  // What leads to the next note of the string leaves from where this one
  // ends.
  legato: {
    fits: (value) => isOneOf(value, LEGATOS),
    piece: 'last',
    only: 'guitar',
    ofItsInstrument: true,
  },
  // A string is bent from where its note is struck.
  bend: {
    fits: (value) =>
      isObject(value) &&
      isOneOf(value.by, BENT_BY) &&
      isOptional(value.before, 'boolean') &&
      isOptional(value.released, 'boolean'),
    piece: 'first',
    only: 'guitar',
    ofItsInstrument: true,
  },
  slideIn: {
    fits: (value) => isOneOf(value, SLIDE_WAYS),
    piece: 'first',
    only: 'guitar',
    ofItsInstrument: true,
  },
  slideOut: {
    fits: (value, note) =>
      note.legato === undefined && isOneOf(value, SLIDE_WAYS),
    piece: 'last',
    only: 'guitar',
    ofItsInstrument: true,
  },
}

// The names of a table's rows.
function fieldsOf<Table extends object>(
  table: Table,
): Extract<keyof Table, string>[] {
  const fields = []
  for (const field in table) fields.push(field)
  return fields
}

const EVENT_FIELDS = fieldsOf(EVENT_MARKS)
const NOTE_FIELDS = fieldsOf(NOTE_MARKS)

function fitsAll(
  on: Json,
  marks: Record<string, Mark>,
  instrument: Instrument,
): boolean {
  return Object.entries(marks).every(([field, mark]) => {
    const value = on[field]
    if (value === undefined) return true
    const isOthers = mark.only !== undefined && mark.only !== instrument
    return !isOthers && mark.fits(value, on, instrument)
  })
}

// Whether every mark a file has on an event is one that an event of this
// instrument's part can have.
export function fitsEventMarks(event: Json, instrument: Instrument): boolean {
  return fitsAll(event, EVENT_MARKS, instrument)
}

// The same for a note.
export function fitsNoteMarks(note: Json, instrument: Instrument): boolean {
  return fitsAll(note, NOTE_MARKS, instrument)
}

// Whether an event has a mark that makes a rest something written.
export function hasWrittenMark(event: Event): boolean {
  return EVENT_FIELDS.some(
    (field) => EVENT_MARKS[field].written && Boolean(event[field]),
  )
}

// One mark is one, and a list of them, as a note's syllables are, as many as
// it holds.
function countOf(value: unknown): number {
  if (Array.isArray(value)) return value.length
  return value ? 1 : 0
}

// How many marks of each name an event has, on itself and on its notes.
export function countMarks(event: Event): Record<MarkName, number> {
  const counts = {
    tie: 0,
    slur: 0,
    hairpin: 0,
    pedal: 0,
    fermata: 0,
    dynamic: 0,
    'chord symbol': 0,
    words: 0,
    lyric: 0,
    tremolo: 0,
    glissando: 0,
  }
  for (const field of EVENT_FIELDS) {
    const { counted } = EVENT_MARKS[field]
    if (counted) counts[counted] += countOf(event[field])
  }
  for (const field of NOTE_FIELDS) {
    const { counted } = NOTE_MARKS[field]
    if (!counted) continue
    for (const note of event.notes) counts[counted] += countOf(note[field])
  }
  return counts
}

export function copyMark<On, Field extends keyof On>(
  from: On,
  to: On,
  field: Field,
): void {
  if (from[field] !== undefined) to[field] = from[field]
}

function isKeptBy(mark: Mark, isFirst: boolean, isLast: boolean): boolean {
  if (mark.piece === 'each') return true
  return mark.piece === 'first' ? isFirst : isLast
}

// Gives one of the tied pieces an event is cut into the marks that piece
// keeps: the event's own, and for each of its notes, in their order, the
// note's.
export function keepPieceMarks(
  event: Event,
  piece: Event,
  isFirst: boolean,
  isLast: boolean,
): void {
  for (const field of EVENT_FIELDS) {
    if (isKeptBy(EVENT_MARKS[field], isFirst, isLast)) {
      copyMark(event, piece, field)
    }
  }
  event.notes.forEach((note, index) => {
    const held = piece.notes[index]
    if (!held) return
    for (const field of NOTE_FIELDS) {
      if (isKeptBy(NOTE_MARKS[field], isFirst, isLast)) {
        copyMark(note, held, field)
      }
    }
  })
}

function isAnothers(mark: Mark, instrument: Instrument): boolean {
  return (
    mark.ofItsInstrument === true ||
    (mark.only !== undefined && mark.only !== instrument)
  )
}

// Takes off an event what it can no longer have once its notes are another
// thing: a slash or a rest has no ornament.
export function dropUnfitMarks(event: Event, instrument: Instrument): void {
  const on: Json = { ...event }
  for (const field of EVENT_FIELDS) {
    const value = event[field]
    if (value === undefined) continue
    if (!EVENT_MARKS[field].fits(value, on, instrument)) delete event[field]
  }
}

// Takes off an event what the part of another instrument than the one it
// was written for does not take: how its notes were fingered and where
// they were on a neck, and what only another instrument has, as a piano
// has its pedal.
export function dropMarksOfAnother(event: Event, instrument: Instrument): void {
  for (const field of EVENT_FIELDS) {
    if (isAnothers(EVENT_MARKS[field], instrument)) delete event[field]
  }
  for (const note of event.notes) {
    for (const field of NOTE_FIELDS) {
      if (isAnothers(NOTE_MARKS[field], instrument)) delete note[field]
    }
  }
}
