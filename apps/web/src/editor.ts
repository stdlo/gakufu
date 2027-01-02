// What the editor holds besides the score. Every change is a function from
// one editor state to the next, so it runs under Node's test runner without
// a browser. Moving the selection and the cursor is in `selection.ts`,
// typing in `entry.ts`, and changes to what is already written in
// `changes.ts`.

import {
  cursorAt,
  dropStaleCompared,
  dropStaleMarks,
  durationTicks,
  eventAt,
  eventAtCursor,
  eventsBetween,
  eventStarts,
  isEarlier,
  isRest,
  nextEvent,
  partAt,
  pastWritableOctaves,
  previousEvent,
  settleLegatos,
  settleOctaveLines,
  staffMeasureAt,
  tiedChain,
  withComparedOf,
  withoutTicks,
  type CopiedOctaveLine,
  type Cursor,
  type Duration,
  type Event,
  type EventRef,
  type Instrument,
  type MeasureRef,
  type Note,
  type Passage,
  type Pitch,
  type Score,
} from '@gakufu/core'
import { withoutStalePasses } from './findings.ts'
import { hasNotes } from './hasNotes.ts'
import { legatosGone } from './legatoWords.ts'
import { brokenJump } from './jumps.ts'
import { inWords, type Told } from './pointer.ts'

// A run of events in one voice. `head` is the end that moves when the
// selection grows; a single event has both ends on it. While a chord is
// being fingered, `note` is which of the head's notes, counted from the
// lowest, the next finger is for, or how many it has once the last note of
// the staff is done. It is held here, so that it goes when the selection
// does, and undo brings back the one that belongs to the score. `landed`
// says that deleting rests, or one note of a chord, left the selection where
// it is, so that pressing Delete once too often doesn't take a note nobody
// selected. `picked` is the one note of the head's chord, counted from the
// lowest, that a change in Normal or Notes is made to alone: `pickedNote`
// reads it. `by` is who selected it, which decides where Notes begins, in
// `writingPlace.ts`. `ahead` is what becomes of the notes that writing on from it
// comes to: they are replaced, as after a note that a person went to and wrote
// over, or they move on. With neither, a letter leaves them and is refused.
export type Selection = {
  anchor: EventRef
  head: EventRef
  note?: number
  landed?: 'rest' | 'note'
  picked?: number
  by: SelectedBy
  ahead?: 'replaced' | 'moved'
}

// Who came to select a place. Only a person who went there, by a key or a
// click, asks for what is there to be written over.
export type SelectedBy =
  | 'person'
  // It is what was written or pasted last.
  | 'writing'
  // The score opened with it.
  | 'opening'
  // The app went there for something else, such as to the next note to finger.
  | 'app'

type Snapshot = {
  score: Score
  selection: Selection | undefined
  cursor: Cursor
  // The last pitch gone to or typed, which the next one is placed near.
  lastPitch: Pitch | undefined
  // Where writing left off on each staff that has been written on.
  leftOff: Cursor[]
  // What the change made from here is called, where a command with a name made
  // it, for an undo of it to say what it took back.
  did?: string
  // The change made from here took off the ticks of measures it left as they
  // were too, for an undo of it to put them back.
  dropsTicks?: true
}

// What the keys do. It is one value, so the editor is never in two modes
// at once, and what only one mode needs is held only while it is on.
export type Mode =
  // Nothing changes the score. While `reading`, the page is the music alone,
  // as on a stand: the bars are away, and a tap or a key turns the page.
  // `touched` is the mode that changes what a finger last touched.
  { name: 'view'; reading?: true; touched?: EditingMode } | EditingMode

export type EditingMode =
  // Keys move, select, and change what is selected. While `selecting`, a
  // move takes the selection on to where it goes. While `marking`, a finger has
  // the marks at the foot of the screen, and a tap only selects.
  | { name: 'normal'; selecting?: true; marking?: true }
  // Notes typed go in at the cursor. While stacking, notes typed, clicked,
  // or picked go into the selected note or chord. While `typing`, the letters
  // of a computer's keyboard are the keys of the piano.
  | { name: 'notes'; stacking: boolean; typing?: true }
  // Digits, and on a guitar letters, finger the selected note and go on.
  // With `otherSide`, the next number goes on the side of the staff that is
  // not its hand's.
  | { name: 'fingers'; otherSide: boolean }
  // Words are typed under the selected note, in a verse, or the words of
  // every verse as one text, which is laid on the notes once it is kept.
  | { name: 'lyrics'; verse: number; text?: VerseText }
  // A chord symbol is typed over the selected note.
  | { name: 'chords' }
  // Whole measures are selected: those from the selection's anchor to its
  // head, on the head's staff or on every staff of its part. While
  // `selecting`, a move takes the selection on by a measure.
  | { name: 'measures'; staves: 'one' | 'part'; selecting?: true }

export type ModeName = Mode['name']

// The words of the verses being typed as text: the places they go on, the
// text those places had, and the text as it is now.
export type VerseText = { places: EventRef[]; was: string; now: string }

// Each mode's name as the app says it.
export const MODE_WORD: Record<ModeName, string> = {
  view: 'View',
  normal: 'Edit',
  notes: 'Notes',
  fingers: 'Fingers',
  lyrics: 'Words',
  chords: 'Chords',
  measures: 'Measures',
}

export const VIEW: Mode = { name: 'view' }
export const READING: Mode = { name: 'view', reading: true }
export const NORMAL: EditingMode = { name: 'normal' }
export const MARKING: EditingMode = { name: 'normal', marking: true }
export const NOTES: EditingMode = { name: 'notes', stacking: false }

// Copied events that follow one another in a voice, the staff and the voice
// they were in, and the octave lines their staff had over them.
export type CopiedLine = {
  staff: number
  voice: number
  events: Event[]
  octaveLines: CopiedOctaveLine[]
}

// What a finger has copied or cut and not pasted yet, which stays in sight until
// it is: what that is in words, the mode in which its place is chosen, a note or
// a whole measure, and whether one was.
export type Carried = {
  says: string
  mode: EditingMode
  isPlaced: boolean
}

export type CutPassage = { score: Score; passage: Passage; left: Passage }

export type Editor = Snapshot & {
  mode: Mode
  // The length the next typed note gets.
  duration: Duration
  // Whether that length was chosen for it and has not been used, so that no
  // note's own length takes its place.
  isLengthChosen: boolean
  // The chord last played on a MIDI instrument, and where writing it left
  // the cursor. It takes another note only while it is selected with the
  // cursor still there.
  chord: { at: EventRef; after: Cursor } | undefined
  clipboard: CopiedLine[]
  // The instrument the copied notes were written for. Its fingers are not
  // another's, so they are pasted only into a part of the same instrument.
  copiedFrom: Instrument | undefined
  carried: Carried | undefined
  // Why the last key press did nothing, when the score refused it.
  notice: string | undefined
  // The command that would have worked, named for the button the notice
  // has beside it.
  offer?: string
  // The issue that was last gone to, by its key. It is the one
  // looked at for as long as the selection stays in its measures.
  issue: string | undefined
  // Whether the measures at the selection are being compared with the original
  // page. A score with no such page, or where that is not offered, has neither.
  comparing?: 'on' | 'off' | undefined
  // What plays round and round while it does. It is no part of the score, and
  // undo leaves it be.
  passage?: Passage | undefined
  // The one note that was selected when repeating began while viewing, which
  // selected the measure it is in. It is selected again when that ends, or
  // when editing begins, so that an edit is of what was chosen for it.
  repeatedFrom?: Selection | undefined
  // Each passage that lost measures to an edit: the score and the passage
  // before it, and what was left, which undoing the edit takes back.
  cutPassages?: CutPassage[] | undefined
  past: Snapshot[]
  future: Snapshot[]
}

export function firstEvent(score: Score): EventRef | undefined {
  const first = { part: 0, staff: 0, measure: 0, voice: 0, event: 0 }
  const has = score.parts[0]?.staves[0]?.measures[0]?.voices[0]?.events[0]
  return has ? first : nextEvent(score, first)
}

// A score opens for viewing, so a stray key can't change it. One with no
// notes yet opens in Notes, since writing them is all there is to do with it.
export function openScore(score: Score): Editor {
  const first = firstEvent(score)
  return {
    score,
    mode: hasNotes(score) ? VIEW : NOTES,
    selection: first && { anchor: first, head: first, by: 'opening' },
    cursor: { part: 0, staff: 0, measure: 0, voice: 0, tick: 0 },
    leftOff: [],
    duration: { base: 'quarter', dots: 0 },
    isLengthChosen: false,
    lastPitch: undefined,
    chord: undefined,
    clipboard: [],
    copiedFrom: undefined,
    carried: undefined,
    notice: undefined,
    issue: undefined,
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

export function samePlace(a: Cursor, b: Cursor): boolean {
  return CURSOR_PLACE.every((field) => a[field] === b[field])
}

const CURSOR_PLACE = ['part', 'staff', 'measure', 'voice', 'tick'] as const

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
  const ref = at && printedAt(editor.score, at)
  return { ...editor, selection: single(ref, 'app') }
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
export function printedAt(score: Score, ref: EventRef): EventRef | undefined {
  for (const step of [nextEvent, previousEvent]) {
    let at: EventRef | undefined = ref
    while (at && !isPrinted(score, at)) at = step(score, at)
    if (at) return at
  }
  return undefined
}

export function single(
  ref: EventRef | undefined,
  by: SelectedBy = 'person',
): Selection | undefined {
  return ref && { anchor: ref, head: ref, by }
}

// A selection brought down to the end that moves, which whoever selected it
// still did.
export function onHead(selection: Selection): Selection {
  const { head, by, ahead } = selection
  return { anchor: head, head, by, ...(ahead && { ahead }) }
}

// The editor where the app went and no person did.
export function byApp(editor: Editor): Editor {
  const { selection } = editor
  return selection
    ? { ...editor, selection: { ...selection, by: 'app' } }
    : editor
}

// What was just written or pasted, selected, so that what comes next goes after
// it and not over it.
export function justWritten(
  ref: EventRef | undefined,
  ahead?: Selection['ahead'],
): Selection | undefined {
  const written = single(ref, 'writing')
  return written && ahead ? { ...written, ahead } : written
}

export function hasEvent(score: Score, ref: EventRef): boolean {
  return (
    score.parts[ref.part]?.staves[ref.staff]?.measures[ref.measure]?.voices[
      ref.voice
    ]?.events[ref.event] !== undefined
  )
}

type Selecting = Pick<Editor, 'score' | 'selection' | 'mode'>

// Whether selecting is held on, so that a move or a press grows the
// selection in place of leaving it.
export function holdsSelecting({ mode }: Pick<Editor, 'mode'>): boolean {
  return (
    (mode.name === 'normal' || mode.name === 'measures') &&
    mode.selecting === true
  )
}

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
export function nearest(score: Score, ref: EventRef): EventRef | undefined {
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

// The one note of the selected chord that is picked, when one is: where the
// chord is, and which of its notes counted from the lowest. Normal and Notes
// have one, and show it. While selecting is held on there is none, since a
// change is then made to all that is selected.
export function pickedNote({
  selection,
  score,
  mode,
}: Selecting): { at: EventRef; place: number; note: Note } | undefined {
  const place = selection?.picked
  const hasOne =
    mode.name === 'notes' ||
    (mode.name === 'normal' && !holdsSelecting({ mode }))
  if (!selection || place === undefined || !hasOne) return undefined
  const at = selection.head
  const note = hasEvent(score, at) ? eventAt(score, at).notes[place] : undefined
  return note && { at, place, note }
}

// Whether the selected chord has as many notes after a change as before it,
// as with a new length, so that the note picked in it still is.
function hasSameChord(editor: Editor, score: Score, head: EventRef): boolean {
  const before = editor.selection?.head
  return (
    before !== undefined &&
    eventAt(editor.score, before).notes.length ===
      eventAt(score, head).notes.length
  )
}

function snapshotOf(editor: Editor): Snapshot {
  const { score, selection, cursor, lastPitch, leftOff } = editor
  return { score, selection, cursor, lastPitch, leftOff }
}

function isOnStaffOf(cursor: Cursor): (other: Cursor) => boolean {
  return ({ part, staff }) => part === cursor.part && staff === cursor.staff
}

// Where writing left off on each staff, once it does so at this cursor.
export function leavingOffAt(editor: Editor, cursor: Cursor): Cursor[] {
  const isOnIts = isOnStaffOf(cursor)
  return [...editor.leftOff.filter((other) => !isOnIts(other)), cursor]
}

// Where writing left off on the staff of a cursor, if it was written on. A note
// that has since come to last over that place is gone past, so that the next one
// doesn't take its place.
export function leftOffOn(editor: Editor, on: Cursor): Cursor | undefined {
  const { score } = editor
  const left = editor.leftOff.find(isOnStaffOf(on))
  if (!left) return undefined
  const cursor = cursorIn(score, left)
  const at = eventAtCursor(score, cursor)
  if (!at || isRest(eventAt(score, at))) return cursor
  const pieces = tiedChain(score, at)
  const start = cursorAt(score, pieces[0] ?? at)
  return isEarlier(start, left) ? placeAfter(score, at) : cursor
}

// The place after a note or a rest, which is the start of the next measure
// where it ends its own and there is one. A note cut by a barline is one note.
export function placeAfter(score: Score, ref: EventRef): Cursor {
  const last = tiedChain(score, ref).at(-1) ?? ref
  const { tick, ...measure } = cursorAt(score, last)
  const lasts = durationTicks(eventAt(score, last).duration)
  const end = { ...measure, tick: tick + lasts }
  const next = { ...end, measure: end.measure + 1, tick: 0 }
  const isOver = !eventAtCursor(score, end) && eventAtCursor(score, next)
  return isOver ? next : cursorIn(score, end)
}

// The note or rest before a cursor in its voice.
export function eventBefore(
  score: Score,
  cursor: Cursor,
): EventRef | undefined {
  const next = eventAtCursor(score, cursor)
  return next ? previousEvent(score, next) : lastEventOf(score, cursor)
}

// A changed score without what the change left stale or joined to nothing,
// and what went that has to be told.
function settle(editor: Editor, changed: Score) {
  const { score, lost } = settleLegatos(changed)
  const lined = settleOctaveLines(withoutStalePasses(dropStaleMarks(score)))
  const atHand = measuresCompared(editor)
  const ticked = dropStaleCompared(
    editor.score,
    lined.score,
    atHand.length === 1 ? atHand[0] : undefined,
  )
  return { ...lined, score: ticked, lost }
}

// The measures that are being compared with the original page.
export function measuresCompared(editor: Editor): number[] {
  if (editor.comparing !== 'on') return []
  const { first, last } = selectedSpan(editor)
  return Array.from({ length: last - first + 1 }, (_, index) => first + index)
}

// Takes a new score into the editor and remembers the old one for undo.
// A change that left the score as it was is not remembered. An edit can
// change how many events a measure has, so the selection is moved onto
// events the new score has. A measure that was unsure is no longer marked
// once its notes are changed, and what was passed as right is passed only
// while it stays as it was. One that was compared with its page has its tick
// only while it stays so too, or is mended as it is compared. An octave line is
// held to the notes that are left under it, and goes when none is, and a guitar's
// hammer-on, pull-off, or slide goes when it has no note to lead to. An edit that
// leaves a jump that cannot be followed, such as by deleting its coda, says so,
// and otherwise one that took any of these off does. One that would write a note
// that cannot be kept is not made.
export function commit(
  editor: Editor,
  changed: Score,
  change: Partial<Editor>,
): Editor {
  const settled =
    changed === editor.score
      ? { score: changed, removed: 0, lost: [] }
      : settle(editor, changed)
  const { score } = settled
  const next = {
    ...editor,
    ...change,
    score,
    notice: undefined,
    offer: undefined,
  }
  if (score === editor.score) return next
  if (editor.mode.name === 'view') return refuseWhileViewing(editor)
  const past = pastWritableOctaves(score, editor.score)
  if (past) return refuse(editor, PAST_OCTAVES[past])
  const head = next.selection && nearest(score, next.selection.head)
  const anchor = next.selection && nearest(score, next.selection.anchor)
  const picked = next.selection?.picked
  const isStillPicked =
    picked !== undefined && head && hasSameChord(editor, score, head)
  const { score: old } = editor
  // An event that has come to the place of the selected one, as when rests
  // before it are made one, was selected by nobody.
  const isStillThere =
    head !== undefined &&
    next.selection !== undefined &&
    sameEvent(head, next.selection.head) &&
    (next.selection !== editor.selection ||
      cursorAt(old, head).tick === cursorAt(score, head).tick)
  const by = (isStillThere && next.selection?.by) || 'app'
  const ahead = isStillThere ? next.selection?.ahead : undefined
  return {
    ...next,
    selection: head &&
      anchor && {
        anchor,
        head,
        by,
        ...(isStillPicked && { picked }),
        ...(ahead && { ahead }),
      },
    notice:
      brokenJump(old, score) ??
      linesGone(settled.removed) ??
      legatosGone(settled.lost),
    past: [...editor.past, snapshotOf(editor)],
    future: [],
  }
}

// What is said of an edit that is not made, because it would put a note
// where none can be written or saved.
const PAST_OCTAVES = {
  low: 'No lower than octave 0.',
  high: 'No higher than octave 9.',
}

// What is said when an edit left octave lines with no note under them.
function linesGone(count: number): string | undefined {
  if (count === 0) return undefined
  return count === 1
    ? 'An octave line left empty was removed.'
    : `${count} octave lines left empty were removed.`
}

export const VIEW_ONLY: Told = {
  keys: 'Viewing. E to edit.',
  touch: 'Viewing. Tap a note, then “Change”.',
}

// The same of a score from a link, whose changes nothing would save.
export const KEEP_FIRST = 'Viewing. Keep the score to edit.'

// What a step is known by beside the state it was made from.
type StepFacts = Pick<Snapshot, 'did' | 'dropsTicks'>

function factsOf({ did, dropsTicks }: Snapshot): StepFacts {
  return {
    ...(did !== undefined && { did }),
    ...(dropsTicks && { dropsTicks }),
  }
}

// Notes what is known of the change that `after` has and `before` had not yet,
// if it has one.
function noted(after: Editor, before: Editor, facts: StepFacts): Editor {
  const last = after.past.at(-1)
  if (!last || after.past.length <= before.past.length) return after
  return { ...after, past: [...after.past.slice(0, -1), { ...last, ...facts }] }
}

// Names the change that `after` has and `before` had not yet, if it has one.
export function named(after: Editor, before: Editor, did: string): Editor {
  return noted(after, before, { did })
}

// Takes in a score that is no more what its page has, so that no measure of it
// stays ticked as compared, whether the change left it as it was or not.
export function commitAwayFromPage(
  editor: Editor,
  changed: Score,
  change: Partial<Editor>,
): Editor {
  if (changed === editor.score) return commit(editor, changed, change)
  const after = commit(editor, withoutTicks(changed), change)
  return noted(after, editor, { dropsTicks: true })
}

// The editor unchanged but for saying something of what was done.
export function say(editor: Editor, notice: string): Editor {
  return { ...editor, notice, offer: undefined }
}

// The editor while viewing, saying that a key that edits did nothing.
export function refuseWhileViewing(editor: Editor): Editor {
  return refuse(editor, VIEW_ONLY, 'edit')
}

// The editor unchanged but for saying why a key press did nothing, and
// offering the command that would have done it when there is one.
export function refuse(
  editor: Editor,
  notice: Told | string,
  offer?: string,
): Editor {
  return { ...editor, notice: inWords(notice), offer }
}

// The score of a step gone back or on to, with the ticks there are now but
// across a change that took them all off.
function scoreOf({ score, dropsTicks }: Snapshot, now: Score): Score {
  return dropsTicks ? score : withComparedOf(score, now)
}

export const NOTHING_TO = {
  undo: 'Nothing to undo.',
  redo: 'Nothing to redo.',
}

export function undo(editor: Editor): Editor {
  if (editor.mode.name === 'view') return refuseWhileViewing(editor)
  const snapshot = editor.past.at(-1)
  if (!snapshot) return refuse(editor, NOTHING_TO.undo)
  return restored({
    ...editor,
    ...snapshot,
    score: scoreOf(snapshot, editor.score),
    past: editor.past.slice(0, -1),
    future: [...editor.future, { ...snapshotOf(editor), ...factsOf(snapshot) }],
  })
}

// An earlier or later state, which may be from Notes with nothing selected
// and be brought back in another mode. Ticking a measure is no edit, so undo
// takes back no tick but on what it changes.
export function restored(editor: Editor): Editor {
  return editor.mode.name === 'notes' ? editor : withSelection(editor)
}

export function redo(editor: Editor): Editor {
  if (editor.mode.name === 'view') return refuseWhileViewing(editor)
  const snapshot = editor.future.at(-1)
  if (!snapshot) return refuse(editor, NOTHING_TO.redo)
  return restored({
    ...editor,
    ...snapshot,
    score: scoreOf(snapshot, editor.score),
    past: [...editor.past, { ...snapshotOf(editor), ...factsOf(snapshot) }],
    future: editor.future.slice(0, -1),
  })
}

// The cursor in another score, where it was or as near to it as an event
// starts.
export function cursorIn(score: Score, cursor: Cursor): Cursor {
  const { part, staff, measure, voice, tick } = cursor
  const last = score.measures.length - 1
  const inScore = score.parts[part]?.staves[staff]
    ? { ...cursor, measure: Math.min(measure, last) }
    : { part: 0, staff: 0, measure: 0, voice: 0, tick: 0 }
  const events = staffMeasureAt(score, inScore).voices[voice]
  const isAtStart = events && eventStarts(events).includes(tick)
  const at = isAtStart ? undefined : eventAtTick(score, inScore)
  return at ? cursorAt(score, at) : inScore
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

// The last event at or before the end of the cursor's measure.
export function lastEventOf(
  score: Score,
  cursor: Cursor,
): EventRef | undefined {
  const { part, staff, measure, voice } = cursor
  const event = staffMeasureAt(score, cursor).voices[voice]?.events.length ?? 0
  return previousEvent(score, { part, staff, measure, voice, event })
}

// The printed event of a voice at a tick of its measure, or the last before
// it, or else the first after it. It is one of the first voice when that
// voice has none.
export function eventAtTick(score: Score, at: Cursor): EventRef | undefined {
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
  if (!selection) return commit(editor, changed, {})
  const head = moved(selection.head)
  // A rest taken into the note before it leaves that note selected.
  const isOnBeat =
    cursorAt(changed, head).tick === cursorAt(score, selection.head).tick
  return commit(editor, changed, {
    selection: {
      ...selection,
      anchor: moved(selection.anchor),
      head,
      by: isOnBeat ? selection.by : 'app',
    },
  })
}

// Applies a change of the score that leaves the selection where it is:
// a lyric, a chord symbol, a key, a time, a tempo.
export function apply(editor: Editor, edit: (score: Score) => Score): Editor {
  return commit(editor, edit(editor.score), {})
}
