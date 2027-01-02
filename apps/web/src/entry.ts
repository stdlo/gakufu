// Typing into the score: notes, rests, chords, and ties, each written where
// the cursor is.

import {
  clefAt,
  clefOf,
  addNote,
  cursorAt,
  durationTicks,
  eventAt,
  eventAtCursor,
  eventStarts,
  insertEvents,
  isRest,
  keyAlter,
  measureMetaAt,
  midiNumber,
  mostAtOnce,
  nearestOctave,
  nextEvent,
  partAt,
  pitchAtStaffLine,
  pitchFromMidi,
  removeTies,
  setNotes,
  settleOctaveLines,
  staffMeasureAt,
  tiedChain,
  toggleTie,
  touchingEvent,
  tupletGroups,
  voiceAt,
  writeEvents,
  WriteRefused,
  type Clef,
  type Cursor,
  type Event,
  type EventRef,
  type Instrument,
  type KeySignature,
  type MeasureRef,
  type Note,
  type Part,
  type Pitch,
  type Score,
  type Step,
  type Tuplet,
} from '@gakufu/core'
import {
  commit,
  justWritten,
  pickedNote,
  leavingOffAt,
  refuse,
  sameEvent,
  samePlace,
  single,
  type Editor,
  type Selection,
} from './editor.ts'
import { isStacking, toggleNotes } from './modes.ts'
import type { Told } from './pointer.ts'
import { soundingAt } from './octaveLineChanges.ts'
import { sayingReplaced } from './restChanges.ts'
import { isFreeAt } from './writingPlace.ts'

const NOT_ONE_PITCH = 'A tie joins two notes of the same pitch.'
const SLASHES_TIED = 'Only a slash in a rhythm is tied, to a slash after it.'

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
export function writtenAt(score: Score, cursor: Cursor): EventRef | undefined {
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

// An event as it goes in where there is no tuplet: one with a tuplet's length
// as a whole group, the rest of it rests.
function withWholeGroup(event: Event): Event[] {
  const { duration } = event
  const rests = Math.max(0, (duration.tuplet?.actual ?? 1) - 1)
  const rest: Event = { duration, notes: [] }
  return [event, ...Array.from({ length: rests }, () => rest)]
}

// What a typed event becomes where the cursor is. On a note of a tuplet
// it takes that tuplet's ratio, since only lengths of the tuplet fit
// there; but a plain length typed on a tuplet's first note that covers
// the whole group replaces the group.
function eventsToWrite(editor: Editor, event: Event): Event[] {
  const { tuplet } = event.duration
  const under = groupAtCursor(editor)
  if (!under) return withWholeGroup(event)
  const replacesGroup =
    !tuplet && under.isStart && durationTicks(event.duration) >= under.ticksLeft
  if (replacesGroup) return [event]
  return [{ ...event, duration: { ...event.duration, tuplet: under.tuplet } }]
}

export const DOES_NOT_FIT = 'That length doesn’t fit here.'
const NO_ROOM: Told = {
  keys: 'No room before the next note. Go to it to write over it.',
  touch: 'No room here. Tap a note to write over it.',
}

// The result of a write, or nothing when the score refuses it.
export function attempt<T>(run: () => T): T | undefined {
  try {
    return run()
  } catch (error) {
    if (error instanceof WriteRefused) return undefined
    throw error
  }
}

// What becomes of the notes that writing on from the cursor comes to. A person
// who went to the note there has it replaced, and what follows it.
function aheadOf({ score, cursor, selection }: Editor): Selection['ahead'] {
  const at = eventAtCursor(score, cursor)
  const isGoneTo =
    at !== undefined &&
    selection?.by === 'person' &&
    sameEvent(selection.head, at) &&
    !isRest(eventAt(score, at))
  return isGoneTo ? 'replaced' : selection?.ahead
}

// Whether events that are written at the cursor would take a note's place.
function wouldTakeNote({ score, cursor }: Editor, events: Event[]): boolean {
  const ticks = events.reduce(
    (sum, { duration }) => sum + durationTicks(duration),
    0,
  )
  return !isFreeAt(score, cursor, ticks)
}

// Writes an event at the cursor, over a note only where a person went to it or
// to one before it that was written on from. A write the score refuses, such as a
// length that doesn't fit the tuplet under the cursor, changes nothing.
function write(
  editor: Editor,
  event: Event,
  change: Pick<Partial<Editor>, 'lastPitch'> = {},
): Editor {
  const ahead = aheadOf(editor)
  const there = eventsToWrite(editor, event)
  const isInWay = ahead !== 'replaced' && wouldTakeNote(editor, there)
  if (isInWay && !ahead) return refuse(editor, NO_ROOM)
  const events = isInWay ? withWholeGroup(event) : there
  const put = isInWay ? insertEvents : writeEvents
  const written = attempt(() => put(editor.score, editor.cursor, events))
  if (!written) return refuse(editor, isInWay ? NO_ROOM : DOES_NOT_FIT)
  const at = writtenAt(written.score, editor.cursor)
  const after = at && nextEvent(written.score, at)
  // After a group, the cursor waits on its second note.
  const cursor =
    events.length > 1 && after ? cursorAt(written.score, after) : written.cursor
  return sayingReplaced(
    editor,
    commit(editor, written.score, {
      ...change,
      isLengthChosen: false,
      selection: justWritten(at, ahead),
      cursor,
      leftOff: leavingOffAt(editor, cursor),
    }),
    written.removed,
  )
}

// The clef a staff is under where a cursor stands.
function clefUnder(score: Score, cursor: Cursor): Clef {
  return clefAt(staffMeasureAt(score, cursor), cursor.tick)
}

// The pitch that sounds for a note written in the middle of the staff where a
// cursor stands.
export function middleAt(score: Score, cursor: Cursor): Pitch {
  return soundingAt(score, cursor, MIDDLE[clefUnder(score, cursor)])
}

// The measure the next note is written in, or the last when the cursor waits
// past the end.
function measureAtCursor({ score, cursor }: Editor): MeasureRef {
  const measure = Math.min(cursor.measure, score.measures.length - 1)
  return { part: cursor.part, staff: cursor.staff, measure }
}

function keyAtCursor(editor: Editor): KeySignature {
  return measureMetaAt(editor.score, measureAtCursor(editor).measure).key
}

// The clef of the note or rest that is selected, or else of the cursor's place.
export function clefHere(editor: Editor): Clef {
  const { score, cursor, selection } = editor
  if (selection) return clefOf(score, selection.head)
  const { measure } = measureAtCursor(editor)
  return clefUnder(score, { ...cursor, measure })
}

// The pitch the next note is likely near: the last one written, or the
// middle of the staff.
export function nearPitch(editor: Editor): Pitch {
  const { measure } = measureAtCursor(editor)
  return (
    editor.lastPitch ?? middleAt(editor.score, { ...editor.cursor, measure })
  )
}

function writePitch(editor: Editor, pitch: Pitch): Editor {
  return write(
    editor,
    { duration: editor.duration, notes: [pitch] },
    { lastPitch: pitch },
  )
}

// Types a note by its letter, at the octave nearest the note before.
function typeNote(editor: Editor, step: Step): Editor {
  if (editor.mode.name !== 'notes') return editor
  const alter = keyAlter(keyAtCursor(editor), step)
  return writePitch(editor, nearestOctave(step, alter, nearPitch(editor)))
}

// A pitch as it is named, such as 'F♯4'.
export function pitchName({ step, alter, octave }: Pitch): string {
  const sign = alter < 0 ? '♭' : '♯'
  return `${step}${sign.repeat(Math.abs(alter))}${octave}`
}

// Why so many notes can't sound together in a part, if they can't.
export function pastMost(part: Part, count: number): string | undefined {
  const most = mostAtOnce(part)
  if (count <= most) return undefined
  return part.instrument === 'recorder'
    ? 'A recorder plays one note at a time.'
    : `All ${most} strings have a note already.`
}

const NOTES_ON: Told = {
  keys: 'Notes is on: the piano’s keys write. Esc ends it.',
  touch: 'The piano writes now. “Done” ends it.',
}

// Writes what a piano's keys played, several held together as one chord,
// spelled in the measure's key signature. It goes where a letter's note would,
// and while stacking into the selected note or chord. In another mode of
// editing it goes to Notes first, and says so.
export function typeKeys(editor: Editor, midis: number[]): Editor {
  if (editor.mode.name === 'view' || midis.length === 0) return editor
  const writing = editor.mode.name === 'notes' ? editor : toggleNotes(editor)
  const upward = midis.toSorted((a, b) => a - b)
  const onto = stackedOn(writing)
  if (onto) return stackKeys(writing, onto, upward)
  const past = pastMost(
    partAt(writing.score, writing.cursor.part),
    midis.length,
  )
  if (past) return refuse(writing, past)
  const notes = upward.map((midi) => pitchFromMidi(midi, keyAtCursor(writing)))
  const written = write(
    writing,
    { duration: writing.duration, notes },
    { lastPitch: notes[0] },
  )
  return writing === editor || written.notice
    ? written
    : refuse(written, NOTES_ON)
}

// Puts the notes of a piano's keys, the lowest first, into the note or chord
// that is stacked on, as one change. A key whose note it has adds none.
function stackKeys(editor: Editor, onto: EventRef, midis: number[]): Editor {
  const { key } = measureMetaAt(editor.score, onto.measure)
  const there = eventAt(editor.score, onto).notes.map((note) =>
    midiNumber(note),
  )
  const added = midis.filter((midi) => !there.includes(midi))
  const [has] = midis
  if (added.length === 0 && has !== undefined) {
    const name = pitchName(pitchFromMidi(has, key))
    return refuse(editor, `${name} is in the chord already.`)
  }
  const part = partAt(editor.score, onto.part)
  const past = pastMost(part, there.length + added.length)
  if (past) return refuse(editor, past)
  return addNotesToEvent(
    editor,
    onto,
    added.map((midi) => pitchFromMidi(midi, key)),
  )
}

// The editor with the cursor at a place and what is there selected, so that
// undoing what is written there leaves both together.
function goneTo(editor: Editor, cursor: Cursor): Editor {
  const there = eventAtCursor(editor.score, cursor)
  return { ...editor, cursor, selection: single(there) }
}

// Places a note where a staff was clicked, or while stacking, puts it into
// the note or chord there.
export function placeNote(
  editor: Editor,
  at: Cursor,
  staffLine: number,
): Editor {
  const key = measureMetaAt(editor.score, at.measure).key
  // The staff is clicked where the note is written.
  const pitch = soundingAt(
    editor.score,
    at,
    pitchAtStaffLine(clefUnder(editor.score, at), staffLine, key),
  )
  const there = goneTo(editor, at)
  const onto = stackedOn(there)
  return onto ? addToEvent(there, onto, pitch) : writePitch(there, pitch)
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
  const at = { ...there, tick }
  const isWritingOn = mode.name === 'notes' && samePlace(at, cursor)
  return write(
    isWritingOn ? editor : goneTo(editor, at),
    {
      duration: editor.duration,
      notes: notes.map((note) => ({ ...note })),
    },
    { lastPitch: notes[0] },
  )
}

// Puts a note picked on a guitar's neck into the score. In Notes mode
// it is written at the cursor like a typed note, and while stacking it
// goes into the selected note or chord. Otherwise it goes into
// the selected event, in place of the note that event has on the same
// string, so a fingering can be changed without retyping the event.
export function pickOnNeck(
  editor: Editor,
  picked: Note,
  onSameString: (note: Note) => boolean,
): Editor {
  const head = editor.selection?.head
  const onto = stackedOn(editor)
  if (onto) return addToEvent(editor, onto, picked)
  if (editor.mode.name === 'notes' || !head) {
    return insertNotes(editor, [picked], 'guitar')
  }
  const { notes } = eventAt(editor.score, head)
  // A pitch the chord has already, pressed on another string, is plucked as
  // the note it has is. The finger that pressed it and the note it led to are
  // on the string it was on.
  const same = notes.find((note) => midiNumber(note) === midiNumber(picked))
  const { finger: _, legato: __, ...marks } = same ?? picked
  const kept = notes.filter((note) => !onSameString(note))
  return commit(
    editor,
    setNotes(editor.score, head, [...kept, { ...marks, ...picked }]),
    {},
  )
}

export function typeRest(editor: Editor): Editor {
  if (editor.mode.name !== 'notes') return editor
  return write(editor, { duration: editor.duration, notes: [] })
}

// The note or chord the next note goes into while stacking: the selected
// one, whether it was just written or gone to. On a rest, or past the last
// note, there is none, and the next note starts one at the cursor.
export function stackedOn(
  editor: Pick<Editor, 'score' | 'mode' | 'selection'>,
): EventRef | undefined {
  const { score, selection } = editor
  const head = selection?.head
  return isStacking(editor) && head && eventAt(score, head).notes.length > 0
    ? head
    : undefined
}

// Whether the chord last played is still the place for another note:
// it is still selected, and the cursor is where writing it left it.
function isOnChord(editor: Editor): boolean {
  const { chord, selection, cursor, mode } = editor
  return (
    mode.name === 'notes' &&
    chord !== undefined &&
    selection !== undefined &&
    sameEvent(selection.head, chord.at) &&
    eventAt(editor.score, chord.at).notes.length > 0 &&
    samePlace(cursor, chord.after)
  )
}

// Types a letter in Notes mode. It writes the next note, or while stacking
// adds to the selected note or chord.
export function typeLetter(editor: Editor, step: Step): Editor {
  return stackedOn(editor)
    ? typeChordNote(editor, step)
    : typeNote(editor, step)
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
  const { score, chord } = editor
  const pitch = pitchFromMidi(midi, keyAtCursor(editor))
  if (isWithHeld && chord && isOnChord(editor)) {
    return addToEvent(editor, chord.at, pitch)
  }
  const written = writePitch(editor, pitch)
  const at = written.selection?.head
  const isWritten = written.score !== score
  return {
    ...written,
    chord: isWritten && at ? { at, after: written.cursor } : undefined,
  }
}

// Adds a note to an event, making a chord.
export function addToEvent(editor: Editor, at: EventRef, pitch: Note): Editor {
  const added = addNotesToEvent(editor, at, [pitch])
  return added.score === editor.score
    ? refuse(editor, `${pitchName(pitch)} is in the chord already.`)
    : added
}

// Adds notes to an event as one change, making a chord. A note cut by a
// barline is several tied events, and each gets them. The next note is still
// placed near the first of the chord, however high the chord has grown.
function addNotesToEvent(
  editor: Editor,
  at: EventRef,
  pitches: Note[],
): Editor {
  const chain = tiedChain(editor.score, at)
  const score = chain.reduce(
    (added, ref, index) =>
      pitches.reduce(
        (chord, pitch) =>
          addNote(
            chord,
            ref,
            index < chain.length - 1 ? { ...pitch, tieToNext: true } : pitch,
          ),
        added,
      ),
    editor.score,
  )
  const { selection } = editor
  return commit(editor, score, {
    lastPitch: editor.lastPitch ?? pitches[0],
    // A person who puts a note on a rest has gone there.
    ...(selection &&
      selection.by !== 'writing' && {
        selection: { ...selection, by: 'person' },
      }),
  })
}

// Adds a note by its letter to the selected event, making a chord. It
// goes above the notes already there, as a chord is spelled upward, so
// the same letter again is the octave. With one note of the chord picked,
// it goes where that letter is nearest to the picked note, which is how a
// note is put under the top of a chord.
export function typeChordNote(editor: Editor, step: Step): Editor {
  const head = editor.selection?.head
  if (!head) return editor
  const alter = keyAlter(measureMetaAt(editor.score, head.measure).key, step)
  const picked = pickedNote(editor)
  if (picked) {
    return addToEvent(editor, head, nearestOctave(step, alter, picked.note))
  }
  const [top] = eventAt(editor.score, head).notes.toSorted(
    (a, b) => midiNumber(b) - midiNumber(a),
  )
  const reference =
    top ??
    editor.lastPitch ??
    middleAt(editor.score, cursorAt(editor.score, head))
  const near = nearestOctave(step, alter, reference)
  const isAbove = !top || midiNumber(near) > midiNumber(top)
  return addToEvent(
    editor,
    head,
    isAbove ? near : { ...near, octave: near.octave + 1 },
  )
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
  if (eventAt(score, head).slash) return refuse(editor, SLASHES_TIED)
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
  if (source.notes.length === 0) {
    return refuse(editor, source.slash ? SLASHES_TIED : NOT_ONE_PITCH)
  }
  const start = cursorAt(editor.score, head)
  const after = { ...start, tick: start.tick + durationTicks(source.duration) }
  const notes = source.notes.map(({ step, alter, octave }) => ({
    step,
    alter,
    octave,
  }))
  // Tying on from a note that a person went to is writing on from it.
  const { selection } = editor
  const ahead = selection?.by === 'person' ? 'replaced' : selection?.ahead
  const written = write(
    { ...editor, cursor: after, selection: justWritten(head, ahead) },
    { duration: editor.duration, notes },
  )
  if (written.score === editor.score) return written
  // The tie is part of the edit just remembered, and an octave line over
  // the first note goes on over the second.
  const { score } = settleOctaveLines(toggleTie(written.score, head))
  return { ...written, score }
}
