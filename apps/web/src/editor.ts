// What the editor holds besides the score, and how the selection and the
// cursor move through it. Every change is a function from one editor
// state to the next, so it runs under Node's test runner without a
// browser. Typing is in `entry.ts`, and changes to what is already
// written in `changes.ts`.

import {
  cursorAt,
  dropStaleMarks,
  eventAt,
  eventAtCursor,
  eventsBetween,
  eventStarts,
  nextEvent,
  partAt,
  previousEvent,
  staffMeasureAt,
  voiceAt,
  type Cursor,
  type Duration,
  type Event,
  type EventRef,
  type Instrument,
  type MeasureRef,
  type Pitch,
  type Score,
} from '@gakufu/core'
import { brokenJump } from './jumps.ts'

// A run of events in one voice. `head` is the end that moves when the
// selection grows; a single event has both ends on it. While a chord is
// being fingered, `note` is which of the head's notes, counted from the
// lowest, the next finger is for, or how many it has once the last note of
// the staff is done. It is held here, so that it goes when the selection
// does, and undo brings back the one that belongs to the score. `landed`
// says that deleting rests left the selection where it is, so that pressing
// Delete once too often doesn't take a note nobody selected.
export type Selection = {
  anchor: EventRef
  head: EventRef
  note?: number
  landed?: true
}

type Snapshot = {
  score: Score
  selection: Selection | undefined
  cursor: Cursor
}

// What the keys do. It is one value, so the editor is never in two modes
// at once, and what only one mode needs is held only while it is on.
export type Mode =
  // Nothing changes the score.
  | { name: 'view' }
  // Keys move, select, and change what is selected.
  | { name: 'normal' }
  // Notes typed go in at the cursor. While stacking, notes typed, clicked,
  // or picked go into one chord until the cursor is moved on.
  | { name: 'notes'; stacking: boolean }
  // Digits, and on a guitar letters, finger the selected note and go on.
  // With `otherSide`, the next number goes on the side of the staff that is
  // not its hand's.
  | { name: 'fingers'; otherSide: boolean }
  // Words are typed under the selected note, in a verse.
  | { name: 'lyrics'; verse: number }
  // A chord symbol is typed over the selected note.
  | { name: 'chords' }
  // Whole measures are selected: those from the selection's anchor to its
  // head, on the head's staff or on every staff of its part.
  | { name: 'measures'; staves: 'one' | 'part' }

export type ModeName = Mode['name']

// Each mode's name as the app says it.
export const MODE_WORD: Record<ModeName, string> = {
  view: 'View',
  normal: 'Normal',
  notes: 'Notes',
  fingers: 'Fingers',
  lyrics: 'Lyrics',
  chords: 'Chords',
  measures: 'Measures',
}

const VIEW: Mode = { name: 'view' }
const NORMAL: Mode = { name: 'normal' }

// Copied events that follow one another in a voice, and the staff and the
// voice they were in.
export type CopiedLine = { staff: number; voice: number; events: Event[] }

export type Editor = Snapshot & {
  mode: Mode
  // The length the next typed note gets.
  duration: Duration
  // The last pitch typed, which the next one is placed near.
  lastPitch: Pitch | undefined
  // The chord being stacked, and where writing it left the cursor. It is
  // the chord only while it is selected with the cursor still there.
  chord: { at: EventRef; after: Cursor } | undefined
  clipboard: CopiedLine[]
  // The instrument the copied notes were written for. Its fingers are not
  // another's, so they are pasted only into a part of the same instrument.
  copiedFrom: Instrument | undefined
  // Why the last key press did nothing, when the score refused it.
  notice: string | undefined
  past: Snapshot[]
  future: Snapshot[]
}

export function firstEvent(score: Score): EventRef | undefined {
  const first = { part: 0, staff: 0, measure: 0, voice: 0, event: 0 }
  const has = score.parts[0]?.staves[0]?.measures[0]?.voices[0]?.events[0]
  return has ? first : nextEvent(score, first)
}

function hasNotes(score: Score): boolean {
  return score.parts.some((part) =>
    part.staves.some((staff) =>
      staff.measures.some((measure) =>
        measure.voices.some((voice) =>
          voice.events.some((event) => event.notes.length > 0),
        ),
      ),
    ),
  )
}

// A score opens for viewing, so a stray key can't change it. One with no
// notes yet opens for editing, since that is all there is to do with it.
export function openScore(score: Score): Editor {
  const first = firstEvent(score)
  return {
    score,
    mode: hasNotes(score) ? VIEW : NORMAL,
    selection: first && { anchor: first, head: first },
    cursor: { part: 0, staff: 0, measure: 0, voice: 0, tick: 0 },
    duration: { base: 'quarter', dots: 0 },
    lastPitch: undefined,
    chord: undefined,
    clipboard: [],
    copiedFrom: undefined,
    notice: undefined,
    past: [],
    future: [],
  }
}

export const EVENT_PLACE = [
  'part',
  'staff',
  'measure',
  'voice',
  'event',
] as const

export function sameEvent(a: EventRef, b: EventRef): boolean {
  return EVENT_PLACE.every((field) => a[field] === b[field])
}

// The event the keys that go somewhere start from: the selected one, or
// with none selected the one at or before the cursor, in the first voice
// when the cursor's has none.
export function here(editor: Editor): EventRef | undefined {
  const { score, selection, cursor } = editor
  if (selection) return selection.head
  const inFirstVoice = { ...cursor, voice: 0 }
  return (
    eventAtCursor(score, cursor) ??
    lastEventOf(score, cursor) ??
    eventAtCursor(score, inFirstVoice) ??
    lastEventOf(score, inFirstVoice)
  )
}

// The editor with something selected, which every mode but Notes always
// has. In Notes the cursor can wait past the last note with nothing
// selected, and the event at it is taken when the mode is left.
export function withSelection(editor: Editor): Editor {
  if (editor.selection) return editor
  const at = here(editor)
  return { ...editor, selection: single(at && printedAt(editor.score, at)) }
}

// The first and the last measure of the selection, whichever way it was
// made, or the cursor's measure with nothing selected.
export function selectedSpan(editor: Pick<Editor, 'selection' | 'cursor'>): {
  first: number
  last: number
} {
  const { selection, cursor } = editor
  const ends = selection
    ? [selection.anchor.measure, selection.head.measure]
    : [cursor.measure]
  return { first: Math.min(...ends), last: Math.max(...ends) }
}

// Whether there is an event that is drawn at a place. Time that a second
// voice leaves unprinted can't be seen, so it is not selected.
export function isPrinted(score: Score, ref: EventRef): boolean {
  return hasEvent(score, ref) && !eventAt(score, ref).hidden
}

// The event at a place, or where that is not printed, the next one of its
// voice that is, or else the last before it.
function printedAt(score: Score, ref: EventRef): EventRef | undefined {
  for (const step of [nextEvent, previousEvent]) {
    let at: EventRef | undefined = ref
    while (at && !isPrinted(score, at)) at = step(score, at)
    if (at) return at
  }
  return undefined
}

export function single(ref: EventRef | undefined): Selection | undefined {
  return ref && { anchor: ref, head: ref }
}

export function hasEvent(score: Score, ref: EventRef): boolean {
  return (
    score.parts[ref.part]?.staves[ref.staff]?.measures[ref.measure]?.voices[
      ref.voice
    ]?.events[ref.event] !== undefined
  )
}

type Selecting = Pick<Editor, 'score' | 'selection' | 'mode'>

// The measures selected in Measures mode, staff by staff.
export function selectedMeasures(editor: Selecting): MeasureRef[] {
  const { selection, score, mode } = editor
  if (mode.name !== 'measures' || !selection) return []
  const { anchor, head } = selection
  const { part } = head
  const first = Math.min(anchor.measure, head.measure)
  const count = Math.abs(anchor.measure - head.measure) + 1
  const staves =
    mode.staves === 'part'
      ? partAt(score, part).staves.map((_, staff) => staff)
      : [head.staff]
  return staves.flatMap((staff) =>
    Array.from({ length: count }, (_, index) => ({
      part,
      staff,
      measure: first + index,
    })),
  )
}

// The printed events a selection covers: from its anchor to its head in their
// voice, or in Measures mode everything in the selected measures, a staff
// and then a voice at a time.
export function selected(editor: Selecting): EventRef[] {
  const { selection, score } = editor
  if (!selection) return []
  // A selection is kept in step with the score by `commit`; one that
  // isn't names no events.
  if (!hasEvent(score, selection.anchor) || !hasEvent(score, selection.head)) {
    return []
  }
  const refs =
    editor.mode.name === 'measures'
      ? selectedMeasures(editor).flatMap((ref) =>
          staffMeasureAt(score, ref).voices.flatMap(({ events }, voice) =>
            events.map((_, event) => ({ ...ref, voice, event })),
          ),
        )
      : eventsBetween(score, selection.anchor, selection.head)
  return refs.filter((ref) => isPrinted(score, ref))
}

// The nearest event to a place that an edit removed: the last event of
// the same voice at or before it.
function nearest(score: Score, ref: EventRef): EventRef | undefined {
  if (hasEvent(score, ref)) return printedAt(score, ref)
  const { part, staff, voice } = ref
  const measure = Math.min(ref.measure, score.measures.length - 1)
  const events =
    score.parts[part]?.staves[staff]?.measures[measure]?.voices[voice]?.events
      .length ?? 0
  if (events > 0) {
    return printedAt(score, {
      part,
      staff,
      measure,
      voice,
      event: Math.min(ref.event, events - 1),
    })
  }
  return firstEvent(score)
}

// Takes a new score into the editor and remembers the old one for undo.
// A change that left the score as it was is not remembered. An edit can
// change how many events a measure has, so the selection is moved onto
// events the new score has. A measure a take was unsure of is no longer
// marked once its notes are changed. An edit that leaves a jump that cannot
// be followed, such as by deleting its coda, says so.
export function commit(
  editor: Editor,
  changed: Score,
  change: Partial<Editor>,
): Editor {
  const score = changed === editor.score ? changed : dropStaleMarks(changed)
  const next = { ...editor, ...change, score, notice: undefined }
  if (score === editor.score) return next
  if (editor.mode.name === 'view') return refuse(editor, VIEW_ONLY)
  const head = next.selection && nearest(score, next.selection.head)
  const anchor = next.selection && nearest(score, next.selection.anchor)
  const { score: old, selection, cursor } = editor
  return {
    ...next,
    selection: head && anchor && { anchor, head },
    notice: brokenJump(old, score),
    past: [...editor.past, { score: old, selection, cursor }],
    future: [],
  }
}

export const VIEW_ONLY = 'Viewing only: press Edit, or E, to change it.'

// The editor while viewing, saying that a key that edits did nothing.
export function refuseWhileViewing(editor: Editor): Editor {
  return refuse(editor, VIEW_ONLY)
}

// The editor unchanged but for saying why a key press did nothing.
export function refuse(editor: Editor, notice: string): Editor {
  return { ...editor, notice }
}

export function undo(editor: Editor): Editor {
  const snapshot = editor.past.at(-1)
  if (!snapshot) return editor
  if (editor.mode.name === 'view') return refuse(editor, VIEW_ONLY)
  const { score, selection, cursor } = editor
  return restored({
    ...editor,
    ...snapshot,
    past: editor.past.slice(0, -1),
    future: [...editor.future, { score, selection, cursor }],
  })
}

// An earlier or later state, which may be from Notes with nothing selected
// and be brought back in another mode.
function restored(editor: Editor): Editor {
  return editor.mode.name === 'notes' ? editor : withSelection(editor)
}

export function redo(editor: Editor): Editor {
  const snapshot = editor.future.at(-1)
  if (!snapshot) return editor
  if (editor.mode.name === 'view') return refuse(editor, VIEW_ONLY)
  const { score, selection, cursor } = editor
  return restored({
    ...editor,
    ...snapshot,
    past: [...editor.past, { score, selection, cursor }],
    future: editor.future.slice(0, -1),
  })
}

// Goes between viewing and editing. The selection stays.
export function setEditing(editor: Editor, editing: boolean): Editor {
  if (!editing) {
    return { ...withSelection(editor), mode: VIEW, notice: undefined }
  }
  return editor.mode.name === 'view'
    ? { ...editor, mode: NORMAL, notice: undefined }
    : editor
}

// The part the selection is in, or the cursor's when nothing is selected.
export function partAtSelection(editor: Editor): number {
  return editor.selection?.head.part ?? editor.cursor.part
}

// Changes how a score is shown, such as whether a part has tablature under
// its staff. It is not an edit of the music: it works while
// viewing, and undo doesn't step through it.
export function display(editor: Editor, show: (score: Score) => Score): Editor {
  // The scores undo and redo hold are shown the same way, so stepping
  // through them doesn't bring the old look back.
  const shown = (snapshot: Snapshot) => ({
    ...snapshot,
    score: show(snapshot.score),
  })
  return {
    ...editor,
    score: show(editor.score),
    past: editor.past.map(shown),
    future: editor.future.map(shown),
  }
}

// Leaves a mode for Normal. Viewing stays viewing.
export function toNormal(editor: Editor): Editor {
  return editor.mode.name === 'view'
    ? editor
    : { ...withSelection(editor), mode: NORMAL }
}

// Notes mode starts at the selected event; leaving it keeps the
// selection.
export function toggleNotes(editor: Editor): Editor {
  if (editor.mode.name === 'notes') return toNormal(editor)
  const head = editor.selection?.head
  return {
    ...editor,
    mode: { name: 'notes', stacking: false },
    cursor: head ? cursorAt(editor.score, head) : editor.cursor,
    selection: single(head),
  }
}

// Moves to the event before or after. In Notes mode the cursor moves
// with it, and can also wait after the last event of the voice.
export function move(
  editor: Editor,
  direction: 'left' | 'right',
  extend = false,
): Editor {
  const { score, selection, mode, cursor } = editor
  if (mode.name === 'notes') {
    const at = eventAtCursor(score, cursor)
    if (direction === 'right') {
      // After a note is written it stays selected and the cursor waits
      // past it. Going on first selects what is at the cursor, so a beat
      // is skipped only by going on again.
      // There is nothing to select in time that is not printed.
      const isAtCursor =
        at &&
        (!isPrinted(score, at) || (selection && sameEvent(selection.head, at)))
      if (!isAtCursor) return { ...editor, selection: single(at) }
      const after = nextEvent(score, at)
      const end = eventStarts(voiceAt(score, at)).at(-1) ?? 0
      return after
        ? atCursor(editor, after)
        : { ...editor, cursor: { ...cursor, tick: end }, selection: undefined }
    }
    const before = at ? previousEvent(score, at) : lastEventOf(score, cursor)
    if (!before) return editor
    return atCursor(editor, before)
  }
  if (!selection) return { ...editor, selection: single(firstEvent(score)) }
  const step = direction === 'left' ? previousEvent : nextEvent
  let head = step(score, selection.head)
  while (head && !isPrinted(score, head)) head = step(score, head)
  if (!head) return editor
  return {
    ...editor,
    selection: extend ? { anchor: selection.anchor, head } : single(head),
  }
}

// The writing cursor at an event of its voice, which is selected when it is
// printed.
export function atCursor(editor: Editor, ref: EventRef): Editor {
  return {
    ...editor,
    cursor: cursorAt(editor.score, ref),
    selection: isPrinted(editor.score, ref) ? single(ref) : undefined,
  }
}

// The last event at or before the end of the cursor's measure.
export function lastEventOf(
  score: Score,
  cursor: Cursor,
): EventRef | undefined {
  const { part, staff, measure, voice } = cursor
  const event = staffMeasureAt(score, cursor).voices[voice]?.events.length ?? 0
  return previousEvent(score, { part, staff, measure, voice, event })
}

// The selection from its anchor to an event: undefined when the two are in
// different voices, but for whole measures, which are from one to the other
// on their staff whatever the voices.
function extended(editor: Editor, ref: EventRef): Selection | undefined {
  const { mode, selection } = editor
  const anchor = selection?.anchor
  const isOnEveryStaff = mode.name === 'measures' && mode.staves === 'part'
  if (anchor?.part !== ref.part) return undefined
  if (anchor.staff !== ref.staff && !isOnEveryStaff) return undefined
  if (anchor.staff === ref.staff && anchor.voice === ref.voice) {
    return { anchor, head: ref }
  }
  if (mode.name !== 'measures') return undefined
  const inFirstVoice = { voice: 0, event: 0 }
  return {
    anchor: { ...anchor, staff: ref.staff, ...inFirstVoice },
    head: { ...ref, ...inFirstVoice },
  }
}

// What selecting on to another staff says. In Measures mode one more M takes
// both.
function oneStaff(mode: Mode): string {
  const presses = mode.name === 'measures' ? 'M' : 'M twice'
  return `A selection stays on one staff: press ${presses} for both.`
}

// Selects an event, as a click does; with `extend`, selects from the
// current selection's anchor to it when both are in one voice, and says when
// they are on two staves of a part. Where the event is not printed, the one
// that is next to it is selected.
export function select(
  editor: Editor,
  place: EventRef,
  extend = false,
): Editor {
  const ref = hasEvent(editor.score, place)
    ? printedAt(editor.score, place)
    : undefined
  if (!ref) return editor
  const selection = extend ? extended(editor, ref) : undefined
  const anchor = editor.selection?.anchor
  const isOtherStaff =
    extend && anchor?.part === ref.part && anchor.staff !== ref.staff
  return {
    ...editor,
    ...(isOtherStaff && !selection && { notice: oneStaff(editor.mode) }),
    selection: selection ?? single(ref),
    cursor: cursorAt(editor.score, ref),
    // The next typed note is placed near the one selected, or near the
    // middle of its staff when a rest is.
    lastPitch: eventAt(editor.score, ref).notes.at(-1),
  }
}

// Moves to a voice of the staff: its event at the cursor's place, or in
// Notes mode the same place in a voice that has nothing there yet.
export function setVoice(editor: Editor, voice: number): Editor {
  const { score, cursor, selection } = editor
  const isWriting = editor.mode.name === 'notes'
  const from = isWriting ? cursor : selection && cursorAt(score, selection.head)
  if (!from) return editor
  const measure = staffMeasureAt(score, from)
  const starts = eventStarts(measure.voices[voice] ?? { events: [] })
  const event = starts.slice(0, -1).findLastIndex((start) => start <= from.tick)
  const { part, staff } = from
  if (isWriting && event !== -1) {
    const ref = { part, staff, measure: from.measure, voice, event }
    if (!isPrinted(score, ref)) return atCursor(editor, ref)
  }
  if (event === -1) {
    return isWriting
      ? { ...editor, cursor: { ...from, voice }, selection: undefined }
      : editor
  }
  return select(editor, { part, staff, measure: from.measure, voice, event })
}

// Turns stacking on or off in Notes mode. The next note starts a chord.
export function toggleStacking(editor: Editor): Editor {
  const { mode } = editor
  if (mode.name !== 'notes') return editor
  return {
    ...editor,
    mode: { name: 'notes', stacking: !mode.stacking },
    chord: undefined,
  }
}

// Starts typing the words under the selected note, in the first verse.
export function enterLyrics(editor: Editor): Editor {
  return { ...withSelection(editor), mode: { name: 'lyrics', verse: 1 } }
}

// Goes to another verse of the words being typed.
export function setVerse(editor: Editor, verse: number): Editor {
  return editor.mode.name === 'lyrics'
    ? { ...editor, mode: { name: 'lyrics', verse } }
    : editor
}

// Starts typing the chord symbol over the selected note.
export function enterChords(editor: Editor): Editor {
  return { ...withSelection(editor), mode: { name: 'chords' } }
}

// Selects the whole measure the selection is in, in its voice.
export function selectMeasure(editor: Editor): Editor {
  const head = here(editor)
  if (!head) return editor
  const last = voiceAt(editor.score, head).events.length - 1
  const first = select(editor, { ...head, event: 0 })
  return select(first, { ...head, event: last }, last > 0)
}

// Moves to the first event of the measure before or after; with `extend`,
// selects from the current selection's anchor to it.
export function moveMeasure(
  editor: Editor,
  by: 1 | -1,
  extend = false,
): Editor {
  const head = here(editor)
  if (!head) return editor
  return goToMeasure(editor, head.measure + by, extend)
}

// Moves to the first event of a measure, on the staff and in the voice the
// selection is in. Whole measures are gone to whatever voices they have.
export function goToMeasure(
  editor: Editor,
  measure: number,
  extend = false,
): Editor {
  const head = here(editor)
  if (!head) return editor
  const target = [head.voice, ...(editor.mode.name === 'measures' ? [0] : [])]
    .map((voice) => ({ ...head, measure, voice, event: 0 }))
    .find((ref) => hasEvent(editor.score, ref))
  return target ? select(editor, target, extend) : editor
}

// Moves to the staff above or below, to what is on the same beat there.
export function moveStaff(editor: Editor, by: 1 | -1): Editor {
  const head = here(editor)
  if (!head) return editor
  const { score } = editor
  const staves = score.parts.flatMap((part, partIndex) =>
    part.staves.map((_, staff) => ({ part: partIndex, staff })),
  )
  const index = staves.findIndex(
    (slot) => slot.part === head.part && slot.staff === head.staff,
  )
  const slot = staves[index + by]
  if (!slot) return editor
  const there = { ...head, ...slot, voice: 0 }
  const { tick } = cursorAt(score, head)
  const event = eventStarts(voiceAt(score, there)).findLastIndex(
    (start, at, starts) => start <= tick && at < starts.length - 1,
  )
  return select(editor, { ...there, event: Math.max(0, event) })
}

// The printed event of a voice at a tick of its measure, or the last before
// it, or else the first after it. It is one of the first voice when that
// voice has none.
function eventAtTick(score: Score, at: Cursor): EventRef | undefined {
  const { part, staff, measure } = at
  const { voices } = staffMeasureAt(score, at)
  for (const voice of [at.voice, 0]) {
    const found = voices[voice]
    if (!found) continue
    const starts = eventStarts(found)
    const event = found.events.findLastIndex(
      ({ hidden }, index) => !hidden && (starts[index] ?? 0) <= at.tick,
    )
    const first = found.events.findIndex(({ hidden }) => !hidden)
    if (first !== -1) {
      return { part, staff, measure, voice, event: Math.max(event, first) }
    }
  }
  return undefined
}

// Takes in a score whose measures have the same time but other events, as
// when rests are taken out or voices made one: the selection stays on the
// beats it was on, in the first voice where its own is gone.
export function commitInPlace(editor: Editor, changed: Score): Editor {
  const { score, selection } = editor
  const moved = (ref: EventRef) =>
    eventAtTick(changed, cursorAt(score, ref)) ?? ref
  return commit(editor, changed, {
    selection: selection && {
      anchor: moved(selection.anchor),
      head: moved(selection.head),
    },
  })
}

// Applies a change of the score that leaves the selection where it is:
// a lyric, a chord symbol, a key, a time, a tempo.
export function apply(editor: Editor, edit: (score: Score) => Score): Editor {
  return commit(editor, edit(editor.score), {})
}
