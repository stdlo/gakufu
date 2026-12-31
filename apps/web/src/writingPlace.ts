// Where Notes begins and what is free there, so that whatever was pressed since
// the last letter, writing goes on where it takes no note that nobody went to.

import {
  barTicks,
  cursorAt,
  durationTicks,
  eventAt,
  eventAtCursor,
  eventStarts,
  isRest,
  previousEvent,
  samePitches,
  staffMeasureAt,
  type Cursor,
  type Duration,
  type EventRef,
  type Pitch,
  type Score,
} from '@gakufu/core'
import {
  cursorIn,
  eventBefore,
  isPrinted,
  justWritten,
  lastEventOf,
  nearest,
  onHead,
  placeAfter,
  restored,
  sameEvent,
  samePlace,
  single,
  type Editor,
  type Selection,
} from './editor.ts'

// The editor with the length of a note as the next one's, so that writing
// another in its place changes the pitch and nothing after it. A length that
// was chosen and has not been used stays.
export function withLengthOf(
  editor: Editor,
  ref: EventRef | undefined,
): Editor {
  const there = ref && eventAt(editor.score, ref)
  if (!there || isRest(there) || editor.isLengthChosen) return editor
  const { base, dots } = there.duration
  return { ...editor, duration: { base, dots } }
}

// The editor with the cursor where the next letter goes, from what is selected.
// A person who went to a note has it written over. What was written last is gone
// on after, and in a score just opened so is all that is written in the voice.
// From where the app went, writing goes on at the first place that is free.
export function toWritingPlace(editor: Editor): Editor {
  const { selection, score } = editor
  if (!selection) return editor
  const { head, by } = selection
  if (by === 'writing') {
    const ahead = selection.ahead === 'moved' ? 'moved' : undefined
    return afterEvent(withLengthOf(editor, head), head, ahead)
  }
  if (by === 'app') return inFreePlace(withLengthOf(editor, head), head)
  const last = by === 'opening' ? lastNoteOn(score, head) : undefined
  if (last) return afterEvent(withLengthOf(editor, last), last)
  return {
    ...withLengthOf(editor, head),
    cursor: cursorAt(score, head),
    selection: single(head, by),
  }
}

// The editor with writing to go on after a note or a rest.
export function afterEvent(
  editor: Editor,
  ref: EventRef,
  ahead?: Selection['ahead'],
): Editor {
  return {
    ...editor,
    cursor: placeAfter(editor.score, ref),
    selection: justWritten(ref, ahead),
    lastPitch: pitchNear(editor, ref),
  }
}

// The pitch that the note after this one is placed near: the last one gone to
// or written, where that is in it.
function pitchNear({ score, selection, lastPitch }: Editor, ref: EventRef) {
  const isLast =
    selection !== undefined &&
    selection.by !== 'app' &&
    sameEvent(selection.head, ref)
  return isLast ? lastPitch : eventAt(score, ref).notes[0]
}

// The editor with writing to go on at the first place from an event on that has
// no note for as long as the next one lasts, or after the last note.
export function inFreePlace(editor: Editor, from: EventRef): Editor {
  const { score, duration } = editor
  const cursor = freePlace(score, from, lengthWritten(duration))
  const at = eventAtCursor(score, cursor)
  if (at && sameEvent(at, from)) {
    const isShown = isPrinted(score, at)
    return {
      ...editor,
      cursor,
      selection: isShown ? single(at, 'app') : undefined,
    }
  }
  const before = eventBefore(score, cursor)
  return {
    ...editor,
    cursor,
    selection:
      before && isPrinted(score, before) ? justWritten(before) : undefined,
    lastPitch: before && pitchUpTo(score, before),
  }
}

// How long what is written with a length lasts: a tuplet goes in whole.
function lengthWritten(duration: Duration): number {
  return durationTicks(duration) * (duration.tuplet?.actual ?? 1)
}

// The first place from an event on that is free for so many ticks. All of a
// measure in which the voice has nothing is.
function freePlace(score: Score, from: EventRef, ticks: number): Cursor {
  let last = from
  for (let { measure } = from; measure < score.measures.length; measure += 1) {
    const at = { ...from, measure }
    const { events } = staffMeasureAt(score, at).voices[from.voice] ?? {
      events: [],
    }
    const starts = eventStarts({ events })
    const first = measure === from.measure ? from.event : 0
    const place = starts
      .map((tick) => ({ ...at, tick }))
      .find((cursor, event) => {
        const there = events[event]
        const isEmpty = there ? isRest(there) : events.length === 0
        return event >= first && isEmpty && isFreeAt(score, cursor, ticks)
      })
    if (place) return place
    if (events.length > 0) last = { ...at, event: events.length - 1 }
  }
  return placeAfter(score, last)
}

// Whether a voice has no note that starts in the time from a cursor on.
export function isFreeAt(
  score: Score,
  { tick, ...from }: Cursor,
  ticks: number,
): boolean {
  // Where the time ends, counted from the start of each measure it reaches.
  let end = tick + ticks
  for (let { measure } = from; measure < score.measures.length; measure += 1) {
    const at = { ...from, measure }
    const { events } = staffMeasureAt(score, at).voices[from.voice] ?? {
      events: [],
    }
    const starts = eventStarts({ events })
    const isIn = (start: number) =>
      start < end && (measure > from.measure || start >= tick)
    if (events.some((event, at) => !isRest(event) && isIn(starts[at] ?? 0))) {
      return false
    }
    end -= barTicks(score, at)
    if (end <= 0) break
  }
  return true
}

// The pitch that is placed near where writing goes on after an event: that of the
// last note up to it.
export function pitchUpTo(score: Score, ref: EventRef): Pitch | undefined {
  const note = noteUpTo(score, ref)
  return note && eventAt(score, note).notes[0]
}

// The last note in a voice up to an event.
function noteUpTo(score: Score, ref: EventRef): EventRef | undefined {
  let at: EventRef | undefined = ref
  while (at && isRest(eventAt(score, at))) at = previousEvent(score, at)
  return at
}

// The last note in the voice of a place.
function lastNoteOn(score: Score, { part, staff, voice }: EventRef) {
  const measure = score.measures.length - 1
  const last = lastEventOf(score, { part, staff, measure, voice, tick: 0 })
  return last && noteUpTo(score, last)
}

// The editor with its score as another device left it, in the same mode and at
// the same place, or the nearest there is. There is nothing to undo: what was
// undone here would take the other device's change back with it, on every
// device. A note that came with it is one nobody went to, so where writing
// would go over it, it goes on at a free place.
export function replaced(editor: Editor, score: Score): Editor {
  const { selection, cursor, duration } = editor
  const head = selection && nearest(score, selection.head)
  const anchor = selection && nearest(score, selection.anchor)
  const ticks = lengthWritten(duration)
  const isOpenTo = (was: Cursor, is: Cursor) =>
    isFreeAt(score, is, ticks) ||
    (!isFreeAt(editor.score, was, ticks) &&
      isUnchanged(
        editor.score,
        eventAtCursor(editor.score, was),
        score,
        eventAtCursor(score, is),
      ))
  const isSame =
    isUnchanged(editor.score, selection?.head, score, head) &&
    (selection?.by !== 'writing' ||
      isOpenTo(
        placeAfter(editor.score, selection.head),
        placeAfter(score, selection.head),
      ))
  const next = restored({
    ...editor,
    score,
    selection:
      head &&
      anchor &&
      (isSame ? { ...onHead(selection), anchor } : { anchor, head, by: 'app' }),
    cursor: cursorIn(score, cursor),
    chord: undefined,
    past: [],
    future: [],
  })
  const at = eventAtCursor(score, next.cursor)
  return editor.mode.name === 'notes' && at && !isOpenTo(cursor, next.cursor)
    ? inFreePlace(next, at)
    : next
}

// Whether an event of one score is in another at the same place, with the same
// pitches.
function isUnchanged(
  before: Score,
  was: EventRef | undefined,
  after: Score,
  is: EventRef | undefined,
): boolean {
  return (
    was !== undefined &&
    is !== undefined &&
    samePlace(cursorAt(before, was), cursorAt(after, is)) &&
    samePitches(eventAt(before, was), eventAt(after, is))
  )
}
