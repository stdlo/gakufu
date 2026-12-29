// How the selection and the writing cursor move through the score: from event
// to event, by measures, between staves and voices, and to what is clicked.

import {
  cursorAt,
  eventAt,
  eventAtCursor,
  eventStarts,
  nextEvent,
  previousEvent,
  staffMeasureAt,
  voiceAt,
  type EventRef,
} from '@gakufu/core'
import {
  eventAtTick,
  firstEvent,
  hasEvent,
  here,
  isPrinted,
  lastEventOf,
  printedAt,
  refuse,
  sameEvent,
  single,
  type Editor,
  type Mode,
  type Selection,
} from './editor.ts'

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

// Selects a chord with one of its notes picked, counted from the lowest,
// as a press on that note's head does. An event of one note or none is
// selected whole.
export function pick(editor: Editor, ref: EventRef, note: number): Editor {
  const chosen = select(editor, ref)
  const { selection } = chosen
  const count = hasEvent(editor.score, ref)
    ? eventAt(editor.score, ref).notes.length
    : 0
  if (!selection || count < 2 || note < 0 || note >= count) return chosen
  return {
    ...chosen,
    selection: { ...selection, picked: note },
    lastPitch: eventAt(editor.score, ref).notes[note],
  }
}

export const REST_HERE =
  'A rest is selected. “Notes” writes a note in its place.'

// Selects what a press on the music is on. In Normal a press on the head
// of one note of a chord picks that note, one beside the heads takes the
// chord whole, and one on a rest says how a note is written there.
// `lines` are the staff lines the event's notes are on, lowest note first,
// and `staffLine` the one that was pressed.
export function pressOn(
  editor: Editor,
  ref: EventRef,
  lines: number[],
  staffLine: number,
): Editor {
  if (editor.mode.name !== 'normal') return select(editor, ref)
  if (lines.length === 0) return refuse(select(editor, ref), REST_HERE, 'notes')
  const away = lines.map((line) => Math.abs(line - staffLine))
  const nearest = away.indexOf(Math.min(...away))
  return (away[nearest] ?? Infinity) <= 1
    ? pick(editor, ref, nearest)
    : select(editor, ref)
}

export const PICK_NEEDS_CHORD =
  'One chord is selected first, and this picks one note of it.'

// Picks the next note up of the selected chord, from the lowest, and after
// the highest the whole chord again.
export function pickNext(editor: Editor): Editor {
  const { selection, score } = editor
  const head = selection?.head
  if (!selection || !head || !sameEvent(selection.anchor, head)) {
    return refuse(editor, PICK_NEEDS_CHORD)
  }
  const count = eventAt(score, head).notes.length
  if (count < 2) return refuse(editor, PICK_NEEDS_CHORD)
  const next = selection.picked === undefined ? 0 : selection.picked + 1
  return next < count ? pick(editor, head, next) : select(editor, head)
}

// Selects on from the anchor to what a pointer chose. On another staff of
// the anchor's part, where `select` would leave the run for that one event,
// the run goes as far along its own staff, and what is said offers the
// measures on both.
export function selectTowards(editor: Editor, ref: EventRef): Editor {
  const { mode, score, selection } = editor
  const anchor = selection?.anchor
  const isOnEveryStaff = mode.name === 'measures' && mode.staves === 'part'
  const isOtherStaff = anchor?.part === ref.part && anchor.staff !== ref.staff
  if (!anchor || !isOtherStaff || isOnEveryStaff) {
    return select(editor, ref, true)
  }
  const { tick } = cursorAt(score, ref)
  const { part, staff, voice } = anchor
  const to = eventAtTick(score, {
    part,
    staff,
    voice,
    measure: ref.measure,
    tick,
  })
  const run = to?.voice === voice ? select(editor, to, true) : editor
  return refuse(run, oneStaff(mode), 'bothStaves')
}

// Takes the measures the selection is in on every staff of its part, in
// Measures mode.
export function selectBothStaves(editor: Editor): Editor {
  const { selection } = editor
  if (!selection) return editor
  const whole = { voice: 0, event: 0 }
  const anchor = { ...selection.anchor, ...whole }
  const head = { ...selection.head, ...whole }
  if (!hasEvent(editor.score, anchor) || !hasEvent(editor.score, head)) {
    return editor
  }
  return {
    ...editor,
    selection: { anchor, head },
    mode: { name: 'measures', staves: 'part' },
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
