// Typing into the score: notes, rests, chords, lengths, ties, and pasting,
// each written where the cursor is.

import {
  addNote,
  cursorAt,
  durationTicks,
  eventAt,
  eventAtCursor,
  eventStarts,
  keyAlter,
  measureMetaAt,
  measureNumbers,
  midiNumber,
  nearestOctave,
  nextEvent,
  partAt,
  pitchAtStaffLine,
  pitchFromMidi,
  removeTies,
  setDuration,
  setDurations,
  setNotes,
  staffMeasureAt,
  tiedChain,
  toggleTie,
  touchingEvent,
  tupletGroups,
  unfingered,
  voiceAt,
  writeEvents,
  WriteRefused,
  type Clef,
  type Cursor,
  type Duration,
  type DurationBase,
  type Event,
  type EventRef,
  type Instrument,
  type MeasureRef,
  type Note,
  type Pitch,
  type Score,
  type Step,
  type Tuplet,
} from '@gakufu/core'
import {
  commit,
  commitInPlace,
  refuse,
  sameEvent,
  selected,
  single,
  type Editor,
} from './editor.ts'

const NOT_ONE_PITCH = 'A tie joins two notes of the same pitch.'

const TRIPLET = { actual: 3, normal: 2 }

// A pitch in the middle of each clef's staff, to place the first typed
// note near.
const MIDDLE: Record<Clef, Pitch> = {
  treble: { step: 'B', alter: 0, octave: 4 },
  bass: { step: 'D', alter: 0, octave: 3 },
  treble8vb: { step: 'B', alter: 0, octave: 3 },
  treble8va: { step: 'B', alter: 0, octave: 5 },
}

// Where an event written at a cursor starts: at the cursor, or at the
// start of the next measure when the cursor was at the end of a full one.
function writtenAt(score: Score, cursor: Cursor): EventRef | undefined {
  return (
    eventAtCursor(score, cursor) ??
    eventAtCursor(score, { ...cursor, measure: cursor.measure + 1, tick: 0 })
  )
}

// The tuplet group under the cursor, and the ticks from the cursor to the
// group's end, when the cursor is on a note of a tuplet.
function groupAtCursor(
  editor: Editor,
): { tuplet: Tuplet; isStart: boolean; ticksLeft: number } | undefined {
  const at = eventAtCursor(editor.score, editor.cursor)
  if (!at) return undefined
  const { events } = voiceAt(editor.score, at)
  const group = tupletGroups(events).find(
    (found) => found.from <= at.event && at.event < found.to,
  )
  if (!group) return undefined
  let ticksLeft = 0
  for (const event of events.slice(at.event, group.to)) {
    ticksLeft += durationTicks(event.duration)
  }
  return { tuplet: group.tuplet, isStart: group.from === at.event, ticksLeft }
}

// What a typed event becomes where the cursor is. On a note of a tuplet
// it takes that tuplet's ratio, since only lengths of the tuplet fit
// there; but a plain length typed on a tuplet's first note that covers
// the whole group replaces the group. Elsewhere, an event with a
// tuplet's length goes in as a whole group, the rest of it rests.
function eventsToWrite(editor: Editor, event: Event): Event[] {
  const { tuplet } = event.duration
  const under = groupAtCursor(editor)
  if (under) {
    const replacesGroup =
      !tuplet &&
      under.isStart &&
      durationTicks(event.duration) >= under.ticksLeft
    if (replacesGroup) return [event]
    return [{ ...event, duration: { ...event.duration, tuplet: under.tuplet } }]
  }
  if (!tuplet) return [event]
  const rest: Event = { duration: event.duration, notes: [] }
  return [event, ...Array.from({ length: tuplet.actual - 1 }, () => rest)]
}

const DOES_NOT_FIT = 'That length doesn’t fit here.'

// The result of a write, or nothing when the score refuses it.
export function attempt<T>(run: () => T): T | undefined {
  try {
    return run()
  } catch (error) {
    if (error instanceof WriteRefused) return undefined
    throw error
  }
}

// Writes an event at the cursor. A write the score refuses, such as a
// length that doesn't fit the tuplet under the cursor, changes nothing.
function write(editor: Editor, event: Event): Editor {
  const events = eventsToWrite(editor, event)
  const written = attempt(() =>
    writeEvents(editor.score, editor.cursor, events),
  )
  if (!written) return refuse(editor, DOES_NOT_FIT)
  const at = writtenAt(written.score, editor.cursor)
  const after = at && nextEvent(written.score, at)
  return commit(editor, written.score, {
    selection: single(at),
    // After a group, the cursor waits on its second note.
    cursor:
      events.length > 1 && after
        ? cursorAt(written.score, after)
        : written.cursor,
  })
}

function clefAt(score: Score, ref: MeasureRef): Clef {
  return staffMeasureAt(score, ref).clef
}

// Types a note by its letter, at the octave nearest the note before.
function typeNote(editor: Editor, step: Step): Editor {
  if (editor.mode.name !== 'notes') return editor
  const { score, cursor } = editor
  const measure = Math.min(cursor.measure, score.measures.length - 1)
  const key = measureMetaAt(score, measure).key
  const reference =
    editor.lastPitch ?? MIDDLE[clefAt(score, { ...cursor, measure })]
  const pitch = nearestOctave(step, keyAlter(key, step), reference)
  return {
    ...write(editor, { duration: editor.duration, notes: [pitch] }),
    lastPitch: pitch,
  }
}

// Places a note where a staff was clicked. While stacking, a click on the
// chord being stacked adds to it, and a click anywhere else starts a
// chord there.
export function placeNote(
  editor: Editor,
  at: Cursor,
  staffLine: number,
): Editor {
  const key = measureMetaAt(editor.score, at.measure).key
  const pitch = pitchAtStaffLine(clefAt(editor.score, at), staffLine, key)
  const { chord } = editor
  if (chord && isStacking(editor)) {
    const onChord = cursorAt(editor.score, chord.at)
    const isOnChord = CURSOR_PLACE.every(
      (field) => at[field] === onChord[field],
    )
    if (isOnChord) return addToEvent(editor, chord.at, pitch)
  }
  const written = write(
    { ...editor, cursor: at },
    { duration: editor.duration, notes: [pitch] },
  )
  return { ...startingChord(editor, written), lastPitch: pitch }
}

// Writes notes as one event where the selection or the cursor is,
// on the first staff of the part that plays the instrument when the
// score has one, and where the cursor is otherwise.
export function insertNotes(
  editor: Editor,
  notes: Note[],
  instrument: Instrument,
): Editor {
  const { score, mode, cursor, selection } = editor
  const here =
    mode.name === 'notes'
      ? cursor
      : selection && cursorAt(score, selection.head)
  if (!here) return editor
  const part = score.parts.findIndex((p) => p.instrument === instrument)
  const there =
    part === -1 || part === here.part
      ? here
      : { ...here, part, staff: 0, voice: 0 }
  // On another staff, the same beat may fall inside a note: the event
  // that holds it is the place.
  const starts = eventStarts(
    staffMeasureAt(score, there).voices[there.voice] ?? { events: [] },
  )
  const tick = starts.findLast((start) => start <= there.tick) ?? 0
  return write(
    { ...editor, cursor: { ...there, tick } },
    { duration: editor.duration, notes: notes.map((note) => ({ ...note })) },
  )
}

// Puts a note picked on a guitar's neck into the score. In Notes mode
// it is written at the cursor like a typed note, and while stacking it
// goes into the chord being stacked. Otherwise it goes into
// the selected event, in place of the note that event has on the same
// string, so a fingering can be changed without retyping the event.
export function pickOnNeck(
  editor: Editor,
  picked: Note,
  onSameString: (note: Note) => boolean,
): Editor {
  const head = editor.selection?.head
  const { chord } = editor
  if (chord && isStacking(editor)) return addToEvent(editor, chord.at, picked)
  if (editor.mode.name === 'notes' || !head) {
    return startingChord(editor, insertNotes(editor, [picked], 'guitar'))
  }
  const kept = eventAt(editor.score, head).notes.filter(
    (note) => !onSameString(note),
  )
  return commit(editor, setNotes(editor.score, head, [...kept, picked]), {})
}

export function typeRest(editor: Editor): Editor {
  if (editor.mode.name !== 'notes') return editor
  return write(editor, { duration: editor.duration, notes: [] })
}

// Whether stacking has a chord started that the next note goes into.
function isStacking(editor: Editor): boolean {
  const { mode } = editor
  return mode.name === 'notes' && mode.stacking && isOnChord(editor)
}

// Whether the chord last started is still the place for another note:
// it is still selected, and the cursor is where writing it left it.
function isOnChord(editor: Editor): boolean {
  const { chord, selection, cursor, mode } = editor
  return (
    mode.name === 'notes' &&
    chord !== undefined &&
    selection !== undefined &&
    sameEvent(selection.head, chord.at) &&
    eventAt(editor.score, chord.at).notes.length > 0 &&
    CURSOR_PLACE.every((field) => cursor[field] === chord.after[field])
  )
}

const CURSOR_PLACE = ['part', 'staff', 'measure', 'voice', 'tick'] as const

// What a write while stacking made is the chord the next notes go into.
function startingChord(before: Editor, written: Editor): Editor {
  const at = written.selection?.head
  const isStacked =
    before.mode.name === 'notes' &&
    before.mode.stacking &&
    written.score !== before.score
  return {
    ...written,
    chord: isStacked && at ? { at, after: written.cursor } : undefined,
  }
}

// Types a letter in Notes mode. It writes the next note, or while stacking
// adds to the chord the notes before it started.
export function typeLetter(editor: Editor, step: Step): Editor {
  if (isStacking(editor)) return typeChordNote(editor, step)
  return startingChord(editor, typeNote(editor, step))
}

// Writes a note played on a MIDI instrument as a letter key writes one:
// at the cursor, with the length the next note gets, and the cursor
// moves on. A key struck while another is held down goes into the chord
// the held one started, whether or not stacking is on.
export function playNote(
  editor: Editor,
  midi: number,
  isWithHeld: boolean,
): Editor {
  if (editor.mode.name !== 'notes') return editor
  const { score, cursor, chord } = editor
  const measure = Math.min(cursor.measure, score.measures.length - 1)
  const pitch = pitchFromMidi(midi, measureMetaAt(score, measure).key)
  if (isWithHeld && chord && isOnChord(editor)) {
    return addToEvent(editor, chord.at, pitch)
  }
  const written = write(editor, { duration: editor.duration, notes: [pitch] })
  const at = written.selection?.head
  const isWritten = written.score !== score
  return {
    ...written,
    chord: isWritten && at ? { at, after: written.cursor } : undefined,
    lastPitch: pitch,
  }
}

// Adds a note to an event, making a chord. A note cut by a barline is
// several tied events, and each gets it.
function addToEvent(editor: Editor, at: EventRef, pitch: Note): Editor {
  const chain = tiedChain(editor.score, at)
  const score = chain.reduce(
    (added, ref, index) =>
      addNote(
        added,
        ref,
        index < chain.length - 1 ? { ...pitch, tieToNext: true } : pitch,
      ),
    editor.score,
  )
  return { ...commit(editor, score, {}), lastPitch: pitch }
}

// Adds a note by its letter to the selected event, making a chord. It
// goes above the notes already there, as a chord is spelled upward, so
// the same letter again is the octave.
export function typeChordNote(editor: Editor, step: Step): Editor {
  const head = editor.selection?.head
  if (!head) return editor
  const alter = keyAlter(measureMetaAt(editor.score, head.measure).key, step)
  const [top] = eventAt(editor.score, head).notes.toSorted(
    (a, b) => midiNumber(b) - midiNumber(a),
  )
  const reference =
    top ?? editor.lastPitch ?? MIDDLE[clefAt(editor.score, head)]
  const near = nearestOctave(step, alter, reference)
  const isAbove = !top || midiNumber(near) > midiNumber(top)
  return addToEvent(
    editor,
    head,
    isAbove ? near : { ...near, octave: near.octave + 1 },
  )
}

// Gives the typed length to every selected note when several events are
// selected: each lasts over the rests after it, and where one would run
// into the next note or the barline nothing changes.
function withDurations(
  editor: Editor,
  refs: EventRef[],
  duration: Duration,
): Editor {
  const hasNotes = refs.some(
    (ref) => eventAt(editor.score, ref).notes.length > 0,
  )
  if (!hasNotes) {
    return {
      ...refuse(editor, 'There are only rests here: no note has a length.'),
      duration,
    }
  }
  const score = attempt(() => setDurations(editor.score, refs, duration))
  if (!score) return refuse(editor, DOES_NOT_FIT)
  if ('runsOnIn' in score) {
    const number = measureNumbers(editor.score.measures)[score.runsOnIn]
    const where = number === 0 ? 'the pickup' : `measure ${number}`
    return refuse(
      editor,
      `That length doesn’t fit in ${where}: a note there would run into ` +
        'the next note or the barline.',
    )
  }
  return { ...commitInPlace(editor, score), duration }
}

// Gives the typed length to the selected event when one event is
// selected in Normal, to every selected note when several or whole measures
// are, and to the next typed note either way.
function withDuration(editor: Editor, duration: Duration): Editor {
  const refs = selected(editor)
  const { name } = editor.mode
  const only = refs.length === 1 ? refs[0] : undefined
  if (name === 'measures' || (name !== 'notes' && refs.length > 1)) {
    return withDurations(editor, refs, duration)
  }
  if (name === 'notes' || !only) return { ...editor, duration }
  // A note of a tuplet keeps its tuplet, as a note typed onto it would.
  const { tuplet } = eventAt(editor.score, only).duration
  const fitted = tuplet && !duration.tuplet ? { ...duration, tuplet } : duration
  const score = attempt(() => setDuration(editor.score, only, fitted))
  return score
    ? commit(editor, score, { duration })
    : refuse(editor, DOES_NOT_FIT)
}

export function setBase(editor: Editor, base: DurationBase): Editor {
  return withDuration(editor, { base, dots: 0 })
}

// Dots the selected event when one is selected outside Notes mode, and
// the next typed note otherwise.
export function toggleDot(editor: Editor): Editor {
  const refs = selected(editor)
  const only = refs.length === 1 ? refs[0] : undefined
  const { base, dots, tuplet } =
    editor.mode.name === 'normal' && only
      ? eventAt(editor.score, only).duration
      : editor.duration
  const next: Duration = { base, dots: dots === 0 ? 1 : 0 }
  const dotted = tuplet ? { ...next, tuplet } : next
  // A dot is for one note: with several selected it is the next typed
  // note's, since their lengths differ.
  return refs.length > 1
    ? { ...editor, duration: dotted }
    : withDuration(editor, dotted)
}

export function toggleTriplet(editor: Editor): Editor {
  const { base, dots, tuplet } = editor.duration
  return {
    ...editor,
    duration: tuplet ? { base, dots } : { base, dots, tuplet: TRIPLET },
  }
}

// Ties the selected note to the next when that is the same pitch, and takes
// a tie it has off. The note just typed in Notes mode is tied on instead:
// when the next is another pitch, the note is typed again after it.
export function tie(editor: Editor): Editor {
  const { score, mode, cursor } = editor
  const head = editor.selection?.head
  if (!head) return editor
  const isJustTyped =
    mode.name === 'notes' && !isSamePlace(cursor, cursorAt(score, head))
  if (isJustTyped) return tieOn(editor, head)
  const toggled = toggleTie(score, head)
  const changed = toggled === score ? removeTies(score, head) : toggled
  if (changed !== score) return commit(editor, changed, {})
  if (mode.name === 'notes') return tieOn(editor, head)
  return refuse(
    editor,
    nextEvent(score, head) && !touchingEvent(score, head)
      ? 'A tie needs the next note to start where this one ends.'
      : NOT_ONE_PITCH,
  )
}

function isSamePlace(a: Cursor, b: Cursor): boolean {
  return a.measure === b.measure && a.tick === b.tick
}

// Ties a note to the next, or to itself typed again after it.
function tieOn(editor: Editor, ref: EventRef): Editor {
  // A note cut by a barline is one note: it goes on from its last piece.
  const head = tiedChain(editor.score, ref).at(-1) ?? ref
  const tied = toggleTie(editor.score, head)
  if (tied !== editor.score) return commit(editor, tied, {})
  const source = eventAt(editor.score, head)
  if (source.notes.length === 0) return refuse(editor, NOT_ONE_PITCH)
  const start = cursorAt(editor.score, head)
  const after = { ...start, tick: start.tick + durationTicks(source.duration) }
  const notes = source.notes.map(({ step, alter, octave }) => ({
    step,
    alter,
    octave,
  }))
  const written = write(
    { ...editor, cursor: after },
    { duration: editor.duration, notes },
  )
  if (written.score === editor.score) return written
  return { ...written, score: toggleTie(written.score, head) }
}

// Copied tuplet notes that are not a whole group, with the rests that
// make them one, since only a whole group can be written where there is
// no tuplet yet.
function withWholeTuplets(events: Event[]): Event[] {
  const whole = [...events]
  for (const group of tupletGroups(events).toReversed()) {
    if (group.complete) continue
    const last = events[group.to - 1]
    if (!last) continue
    const rest: Event = { duration: last.duration, notes: [] }
    const missing =
      group.tuplet.actual - ((group.to - group.from) % group.tuplet.actual)
    whole.splice(group.to, 0, ...Array.from({ length: missing }, () => rest))
  }
  return whole
}

// Where copied events go: from the cursor on in Notes mode, from the start
// of the first selected measure in Measures, and otherwise from the start of
// the selection. Several voices are whole measures, and start with one.
function pasteStart(editor: Editor): Cursor | undefined {
  const { score, mode, cursor, clipboard } = editor
  const start = selected(editor)[0]
  const at = mode.name === 'notes' ? cursor : start && cursorAt(score, start)
  if (!at) return undefined
  const head = editor.selection?.head
  const place =
    mode.name === 'measures' && head
      ? { ...at, staff: head.staff, voice: head.voice }
      : at
  return clipboard.length > 1 ? { ...place, tick: 0 } : place
}

// Writes what was copied. A run of one voice goes where the selection or
// the cursor is; several voices go each into its own, and two staves into
// the two staves of a piano part.
export function paste(editor: Editor): Editor {
  const { score, clipboard, copiedFrom } = editor
  const at = pasteStart(editor)
  if (!at || clipboard.length === 0) return editor
  const part = partAt(score, at.part)
  const hasTwoStaves = new Set(clipboard.map(({ staff }) => staff)).size > 1
  if (hasTwoStaves && part.staves.length === 1) {
    return refuse(editor, 'What was copied has two staves, and this part one.')
  }
  const places = clipboard.map(({ staff, voice }) => ({
    ...at,
    staff: hasTwoStaves ? staff : at.staff,
    voice: clipboard.length > 1 ? voice : at.voice,
  }))
  const isSameInstrument = part.instrument === copiedFrom
  const written = attempt(() =>
    clipboard.reduce<{ score: Score; ends: Cursor[] }>(
      (before, { events }, index) => {
        const copied = isSameInstrument ? events : events.map(forAnother)
        const place = places[index] ?? at
        const fitting = eventsFitting(before.score, place, copied)
        const { score: after, cursor } = writeEvents(
          before.score,
          place,
          fitting,
        )
        return { score: after, ends: [...before.ends, cursor] }
      },
      { score, ends: [] },
    ),
  )
  if (!written) return refuse(editor, DOES_NOT_FIT)
  // Of several voices, the first on the staff pasted at goes on.
  const shown = places.findIndex(({ staff }) => staff === at.staff)
  return commit(editor, written.score, {
    cursor: written.ends[shown] ?? at,
    selection: single(writtenAt(written.score, places[shown] ?? at)),
  })
}

// An event as another instrument can have it: a finger's number is for
// the instrument it was written for, and only a piano has a pedal. Its
// other marks go with it, and one cut in two by the copy is removed
// where the events are written, as any mark missing an end is.
function forAnother(event: Event): Event {
  const copied = { ...event, notes: event.notes.map(unfingered) }
  delete copied.pedalStart
  delete copied.pedalEnd
  return copied
}

// Copied events as they can be written at a place: a tuplet cut short goes
// into a tuplet as it is, and is made whole anywhere else.
function eventsFitting(score: Score, at: Cursor, events: Event[]): Event[] {
  const under = eventAtCursor(score, at)
  return under && eventAt(score, under).duration.tuplet
    ? events
    : withWholeTuplets(events)
}
