// What the editor holds besides the score, and every change a key or a
// click makes to it. Each change is a function from one editor state to
// the next, so it runs under Node's test runner without a browser.

import {
  addNote,
  alterNotes,
  cursorAt,
  deleteEvents,
  deleteMeasures,
  durationTicks,
  eventAt,
  eventAtCursor,
  eventsBetween,
  eventStarts,
  insertMeasures,
  intervalForSemitones,
  keyAlter,
  measureMetaAt,
  nearestOctave,
  nextEvent,
  pitchAtStaffLine,
  previousEvent,
  setDuration,
  shiftSteps,
  staffMeasureAt,
  toggleArticulation,
  toggleSlur,
  toggleTie,
  transposeEvents,
  transposeScore,
  voiceAt,
  writeEvents,
  WriteRefused,
  type Articulation,
  type Clef,
  type Cursor,
  type Duration,
  type DurationBase,
  type Event,
  type EventRef,
  type Instrument,
  type Interval,
  type MeasureRef,
  type Note,
  type Pitch,
  type Score,
  type Step,
} from '@gakufu/core'

// A run of events in one voice. `head` is the end that moves when the
// selection grows; a single event has both ends on it.
export type Selection = { anchor: EventRef; head: EventRef }

type Snapshot = {
  score: Score
  selection: Selection | undefined
  cursor: Cursor
}

export type Editor = Snapshot & {
  // In entry mode, notes typed go in at the cursor.
  mode: 'select' | 'entry'
  // The length the next typed note gets.
  duration: Duration
  // The last pitch typed, which the next one is placed near.
  lastPitch: Pitch | undefined
  clipboard: Event[]
  past: Snapshot[]
  future: Snapshot[]
}

const TRIPLET = { actual: 3, normal: 2 }
const OCTAVE: Interval = { steps: 7, semitones: 12 }

// A pitch in the middle of each clef's staff, to place the first typed
// note near.
const MIDDLE: Record<Clef, Pitch> = {
  treble: { step: 'B', alter: 0, octave: 4 },
  bass: { step: 'D', alter: 0, octave: 3 },
  treble8vb: { step: 'B', alter: 0, octave: 3 },
}

function firstEvent(score: Score): EventRef | undefined {
  const first = { part: 0, staff: 0, measure: 0, voice: 0, event: 0 }
  const has = score.parts[0]?.staves[0]?.measures[0]?.voices[0]?.events[0]
  return has ? first : nextEvent(score, first)
}

export function openScore(score: Score): Editor {
  const first = firstEvent(score)
  return {
    score,
    mode: 'select',
    selection: first && { anchor: first, head: first },
    cursor: { part: 0, staff: 0, measure: 0, voice: 0, tick: 0 },
    duration: { base: 'quarter', dots: 0 },
    lastPitch: undefined,
    clipboard: [],
    past: [],
    future: [],
  }
}

function single(ref: EventRef | undefined): Selection | undefined {
  return ref && { anchor: ref, head: ref }
}

function hasEvent(score: Score, ref: EventRef): boolean {
  return (
    score.parts[ref.part]?.staves[ref.staff]?.measures[ref.measure]?.voices[
      ref.voice
    ]?.events[ref.event] !== undefined
  )
}

// The events a selection covers, in score order.
export function selected(
  editor: Pick<Editor, 'score' | 'selection'>,
): EventRef[] {
  const { selection, score } = editor
  if (!selection) return []
  return eventsBetween(score, selection.anchor, selection.head)
}

// Takes a new score into the editor and remembers the old one for undo.
// A change that left the score as it was is not remembered.
function commit(editor: Editor, score: Score, change: Partial<Editor>): Editor {
  const next = { ...editor, ...change, score }
  if (score === editor.score) return next
  const { score: old, selection, cursor } = editor
  return {
    ...next,
    past: [...editor.past, { score: old, selection, cursor }],
    future: [],
  }
}

export function undo(editor: Editor): Editor {
  const snapshot = editor.past.at(-1)
  if (!snapshot) return editor
  const { score, selection, cursor } = editor
  return {
    ...editor,
    ...snapshot,
    past: editor.past.slice(0, -1),
    future: [...editor.future, { score, selection, cursor }],
  }
}

export function redo(editor: Editor): Editor {
  const snapshot = editor.future.at(-1)
  if (!snapshot) return editor
  const { score, selection, cursor } = editor
  return {
    ...editor,
    ...snapshot,
    past: [...editor.past, { score, selection, cursor }],
    future: editor.future.slice(0, -1),
  }
}

// Entry mode starts at the selected event; leaving it keeps the
// selection.
export function toggleEntry(editor: Editor): Editor {
  if (editor.mode === 'entry') return { ...editor, mode: 'select' }
  const head = editor.selection?.head
  return {
    ...editor,
    mode: 'entry',
    cursor: head ? cursorAt(editor.score, head) : editor.cursor,
    selection: single(head),
  }
}

// Where an event written at a cursor starts: at the cursor, or at the
// start of the next measure when the cursor was at the end of a full one.
function writtenAt(score: Score, cursor: Cursor): EventRef | undefined {
  return (
    eventAtCursor(score, cursor) ??
    eventAtCursor(score, { ...cursor, measure: cursor.measure + 1, tick: 0 })
  )
}

// What a typed event becomes where the cursor is. On a note of a tuplet
// it takes that tuplet's ratio, since only lengths of the tuplet fit
// there. Elsewhere, an event with a tuplet's length goes in as a whole
// group, the rest of it rests.
function eventsToWrite(editor: Editor, event: Event): Event[] {
  const existing = eventAtCursor(editor.score, editor.cursor)
  const inTuplet = existing && eventAt(editor.score, existing).duration.tuplet
  if (inTuplet) {
    return [{ ...event, duration: { ...event.duration, tuplet: inTuplet } }]
  }
  const { tuplet } = event.duration
  if (!tuplet) return [event]
  const rest: Event = { duration: event.duration, notes: [] }
  return [event, ...Array.from({ length: tuplet.actual - 1 }, () => rest)]
}

// The result of a write, or nothing when the score refuses it.
function attempt<T>(run: () => T): T | undefined {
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
  if (!written) return editor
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
export function typeNote(editor: Editor, step: Step): Editor {
  if (editor.mode !== 'entry') return editor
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

// Places a note where a staff was clicked.
export function placeNote(
  editor: Editor,
  at: Cursor,
  staffLine: number,
): Editor {
  const key = measureMetaAt(editor.score, at.measure).key
  const pitch = pitchAtStaffLine(clefAt(editor.score, at), staffLine, key)
  return {
    ...write(
      { ...editor, cursor: at },
      { duration: editor.duration, notes: [pitch] },
    ),
    lastPitch: pitch,
  }
}

// Writes notes as one event where the selection or the entry cursor is,
// on the first staff of the part that plays the instrument when the
// score has one, and where the cursor is otherwise.
export function insertNotes(
  editor: Editor,
  notes: Note[],
  instrument: Instrument,
): Editor {
  const { score, mode, cursor, selection } = editor
  const here =
    mode === 'entry' ? cursor : selection && cursorAt(score, selection.head)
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

export function typeRest(editor: Editor): Editor {
  if (editor.mode !== 'entry') return editor
  return write(editor, { duration: editor.duration, notes: [] })
}

// An event and the events after it that it is tied into: one note that a
// barline cut into pieces, which is edited as one.
function tiedChain(score: Score, ref: EventRef): EventRef[] {
  const chain = [ref]
  let last = ref
  while (eventAt(score, last).notes.some((note) => note.tieToNext)) {
    const next = nextEvent(score, last)
    if (!next) break
    chain.push(next)
    last = next
  }
  return chain
}

// Adds a note by its letter to the selected event, making a chord.
export function typeChordNote(editor: Editor, step: Step): Editor {
  const head = editor.selection?.head
  if (!head) return editor
  const key = measureMetaAt(editor.score, head.measure).key
  const reference =
    eventAt(editor.score, head).notes.at(-1) ??
    editor.lastPitch ??
    MIDDLE[clefAt(editor.score, head)]
  const pitch = nearestOctave(step, keyAlter(key, step), reference)
  const chain = tiedChain(editor.score, head)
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

// Gives the typed length to the selected event when one event is
// selected outside entry mode, and to the next typed note either way.
function withDuration(editor: Editor, duration: Duration): Editor {
  const refs = selected(editor)
  const only = refs.length === 1 ? refs[0] : undefined
  if (editor.mode === 'entry' || !only) return { ...editor, duration }
  const score = attempt(() => setDuration(editor.score, only, duration))
  return score ? commit(editor, score, { duration }) : editor
}

export function setBase(editor: Editor, base: DurationBase): Editor {
  return withDuration(editor, { base, dots: 0 })
}

// Dots the selected event when one is selected outside entry mode, and
// the next typed note otherwise.
export function toggleDot(editor: Editor): Editor {
  const refs = selected(editor)
  const only = refs.length === 1 ? refs[0] : undefined
  const { base, dots, tuplet } =
    editor.mode === 'select' && only
      ? eventAt(editor.score, only).duration
      : editor.duration
  const next: Duration = { base, dots: dots === 0 ? 1 : 0 }
  return withDuration(editor, tuplet ? { ...next, tuplet } : next)
}

export function toggleTriplet(editor: Editor): Editor {
  const { base, dots, tuplet } = editor.duration
  return {
    ...editor,
    duration: tuplet ? { base, dots } : { base, dots, tuplet: TRIPLET },
  }
}

// Moves to the event before or after. In entry mode the cursor moves
// with it, and can also wait after the last event of the voice.
export function move(
  editor: Editor,
  direction: 'left' | 'right',
  extend = false,
): Editor {
  const { score, selection, mode, cursor } = editor
  if (mode === 'entry') {
    const at = eventAtCursor(score, cursor)
    if (direction === 'right') {
      if (!at) return editor
      const after = nextEvent(score, at)
      const end = eventStarts(voiceAt(score, at)).at(-1) ?? 0
      return after
        ? {
            ...editor,
            cursor: cursorAt(score, after),
            selection: single(after),
          }
        : { ...editor, cursor: { ...cursor, tick: end }, selection: undefined }
    }
    const before = at ? previousEvent(score, at) : lastEventOf(score, cursor)
    if (!before) return editor
    return {
      ...editor,
      cursor: cursorAt(score, before),
      selection: single(before),
    }
  }
  if (!selection) return { ...editor, selection: single(firstEvent(score)) }
  const step = direction === 'left' ? previousEvent : nextEvent
  const head = step(score, selection.head)
  if (!head) return editor
  return {
    ...editor,
    selection: extend ? { anchor: selection.anchor, head } : single(head),
  }
}

// The last event at or before the end of the cursor's measure.
function lastEventOf(score: Score, cursor: Cursor): EventRef | undefined {
  const { part, staff, measure, voice } = cursor
  const event = voiceAt(score, cursor).events.length
  return previousEvent(score, { part, staff, measure, voice, event })
}

// Selects an event, as a click does; with `extend`, selects from the
// current selection's anchor to it when both are in one voice.
export function select(editor: Editor, ref: EventRef, extend = false): Editor {
  if (!hasEvent(editor.score, ref)) return editor
  const anchor = editor.selection?.anchor
  const sameVoice =
    anchor &&
    anchor.part === ref.part &&
    anchor.staff === ref.staff &&
    anchor.voice === ref.voice
  return {
    ...editor,
    selection: extend && sameVoice ? { anchor, head: ref } : single(ref),
    cursor: cursorAt(editor.score, ref),
    // The next typed note is placed near the one selected, or near the
    // middle of its staff when a rest is.
    lastPitch: eventAt(editor.score, ref).notes.at(-1),
  }
}

// Moves to a voice of the staff: its event at the cursor's place, or in
// entry mode the same place in a voice that has nothing there yet.
export function setVoice(editor: Editor, voice: number): Editor {
  const { score, cursor, selection, mode } = editor
  const from =
    mode === 'entry' ? cursor : selection && cursorAt(score, selection.head)
  if (!from) return editor
  const measure = staffMeasureAt(score, from)
  const starts = eventStarts(measure.voices[voice] ?? { events: [] })
  const event = starts.slice(0, -1).findLastIndex((start) => start <= from.tick)
  const { part, staff } = from
  if (event === -1) {
    return mode === 'entry'
      ? { ...editor, cursor: { ...from, voice }, selection: undefined }
      : editor
  }
  return select(editor, { part, staff, measure: from.measure, voice, event })
}

// Moves to the first event of the measure before or after.
export function moveMeasure(editor: Editor, by: 1 | -1): Editor {
  const head = editor.selection?.head
  if (!head) return editor
  const measure = head.measure + by
  if (measure < 0 || measure >= editor.score.measures.length) return editor
  const target = { ...head, measure, event: 0 }
  return hasEvent(editor.score, target) ? select(editor, target) : editor
}

// Moves to the staff above or below, at the same measure.
export function moveStaff(editor: Editor, by: 1 | -1): Editor {
  const head = editor.selection?.head
  if (!head) return editor
  const staves = editor.score.parts.flatMap((part, partIndex) =>
    part.staves.map((_, staff) => ({ part: partIndex, staff })),
  )
  const index = staves.findIndex(
    (slot) => slot.part === head.part && slot.staff === head.staff,
  )
  const slot = staves[index + by]
  if (!slot) return editor
  return select(editor, { ...head, ...slot, voice: 0, event: 0 })
}

function editSelected(
  editor: Editor,
  edit: (score: Score, refs: EventRef[]) => Score,
): Editor {
  const refs = selected(editor)
  if (refs.length === 0) return editor
  const score = edit(editor.score, refs)
  const head = editor.selection?.head
  const lastPitch = head ? eventAt(score, head).notes.at(-1) : undefined
  return commit(editor, score, {
    lastPitch: lastPitch ?? editor.lastPitch,
  })
}

// Changes the pitch of the selected notes, and of the pieces each is
// tied into, so a note cut by a barline moves whole.
function repitchSelected(
  editor: Editor,
  edit: (score: Score, refs: EventRef[]) => Score,
): Editor {
  return editSelected(editor, (score, refs) => {
    const seen = new Set<string>()
    const all = refs
      .flatMap((ref) => tiedChain(score, ref))
      .filter((ref) => {
        const key = `${ref.measure}:${ref.event}`
        return !seen.has(key) && seen.add(key)
      })
    return edit(score, all)
  })
}

export function pitchSteps(editor: Editor, steps: number): Editor {
  return repitchSelected(editor, (score, refs) =>
    shiftSteps(score, refs, steps),
  )
}

export function pitchOctave(editor: Editor, by: 1 | -1): Editor {
  const interval = {
    steps: OCTAVE.steps * by,
    semitones: OCTAVE.semitones * by,
  }
  return repitchSelected(editor, (score, refs) =>
    transposeEvents(score, refs, interval),
  )
}

// Sharpens or flattens the selected notes by a semitone, keeping each on
// its staff line.
export function pitchAlter(editor: Editor, by: 1 | -1): Editor {
  return repitchSelected(editor, (score, refs) => alterNotes(score, refs, by))
}

// Moves the selection by semitones when it covers more than one event,
// and the whole score, key signatures included, when it doesn't.
export function transpose(editor: Editor, semitones: number): Editor {
  const refs = selected(editor)
  const measure = refs[0]?.measure ?? 0
  const key = measureMetaAt(editor.score, measure).key
  const interval = intervalForSemitones(semitones, key)
  return commit(
    editor,
    refs.length > 1
      ? transposeEvents(editor.score, refs, interval)
      : transposeScore(editor.score, interval),
    {},
  )
}

export function articulate(editor: Editor, articulation: Articulation): Editor {
  return editSelected(editor, (score, refs) =>
    toggleArticulation(score, refs, articulation),
  )
}

// Ties the selected note to the next. In entry mode, when the next note
// isn't the same pitch, the note is typed again right after it and tied.
export function tie(editor: Editor): Editor {
  const head = editor.selection?.head
  if (!head) return editor
  const tied = toggleTie(editor.score, head)
  if (tied !== editor.score || editor.mode !== 'entry') {
    return commit(editor, tied, {})
  }
  const source = eventAt(editor.score, head)
  if (source.notes.length === 0) return editor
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
  if (written.score === editor.score) return editor
  return { ...written, score: toggleTie(written.score, head) }
}

// Slurs the selection from its first event to its last; a single
// selected event is slurred to the one after it.
export function slur(editor: Editor): Editor {
  const refs = selected(editor)
  const first = refs[0]
  const last =
    refs.length > 1 ? refs.at(-1) : first && nextEvent(editor.score, first)
  if (!first || !last) return editor
  return commit(editor, toggleSlur(editor.score, first, last), {})
}

// Turns the selection into rests. In entry mode it takes back the event
// before the cursor instead, and the cursor returns to it.
export function remove(editor: Editor): Editor {
  if (editor.mode === 'entry') {
    const at = eventAtCursor(editor.score, editor.cursor)
    const before = at
      ? previousEvent(editor.score, at)
      : lastEventOf(editor.score, editor.cursor)
    if (!before) return editor
    return commit(editor, deleteEvents(editor.score, [before]), {
      cursor: cursorAt(editor.score, before),
      selection: single(before),
    })
  }
  return editSelected(editor, deleteEvents)
}

export function copy(editor: Editor): Editor {
  return {
    ...editor,
    clipboard: selected(editor).map((ref) => eventAt(editor.score, ref)),
  }
}

export function cut(editor: Editor): Editor {
  return remove({ ...copy(editor), mode: 'select' })
}

// Writes the copied events from the cursor on in entry mode, and from
// the start of the selection otherwise.
export function paste(editor: Editor): Editor {
  const start = selected(editor)[0]
  const at =
    editor.mode === 'entry'
      ? editor.cursor
      : start && cursorAt(editor.score, start)
  if (!at || editor.clipboard.length === 0) return editor
  const written = attempt(() => writeEvents(editor.score, at, editor.clipboard))
  if (!written) return editor
  return commit(editor, written.score, {
    cursor: written.cursor,
    selection: single(writtenAt(written.score, at)),
  })
}

// Adds an empty measure before the selected one, or after it.
export function addMeasure(editor: Editor, where: 'before' | 'after'): Editor {
  const measure = editor.selection?.head.measure ?? 0
  const at = where === 'before' ? measure : measure + 1
  const score = insertMeasures(editor.score, at, 1)
  const head = editor.selection?.head
  return commit(editor, score, {
    selection:
      head && where === 'before'
        ? single({ ...head, measure: head.measure + 1 })
        : editor.selection,
  })
}

// Removes the measures the selection touches.
export function removeMeasures(editor: Editor): Editor {
  const refs = selected(editor)
  const first = refs[0]
  if (!first) return editor
  const last = refs.at(-1)?.measure ?? first.measure
  const score = deleteMeasures(
    editor.score,
    first.measure,
    last - first.measure + 1,
  )
  const { part, staff } = first
  const measure = Math.min(first.measure, score.measures.length - 1)
  const head = { part, staff, measure, voice: 0, event: 0 }
  return commit(editor, score, {
    selection: single(hasEvent(score, head) ? head : firstEvent(score)),
    cursor: { part, staff, measure, voice: 0, tick: 0 },
  })
}

// Applies a change of the score that leaves the selection where it is:
// a lyric, a chord symbol, a key, a time, a tempo.
export function apply(editor: Editor, edit: (score: Score) => Score): Editor {
  return commit(editor, edit(editor.score), {})
}
