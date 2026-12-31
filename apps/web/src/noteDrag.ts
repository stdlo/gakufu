// Moving what is selected up or down by a drag: of a mouse, by as many steps
// as it goes along the staff, and of a finger, by steps far enough apart for
// one to be stopped at.

import { eventAt, partAt, soundOf, type Pitch } from '@gakufu/core'
import { pitchSteps } from './changes.ts'
import {
  hasEvent,
  holdsSelecting,
  pickedNote,
  selected,
  type Editor,
} from './editor.ts'
import { pitchName } from './entry.ts'
import { setEditing } from './modes.ts'
import { audition } from './playback.ts'
import { getEditor, update } from './store.ts'
import { FINGER_REACH, type Point, type Under } from './underPointer.ts'

// Each step is taken from `start`, the editor as the drag found it, so the
// whole drag is one step for Undo. `last` is the editor as the drag left it:
// once something else has changed that, the drag is over.
export type NoteDrag = { start: Editor; last: Editor; steps: number }

// Takes hold of what is selected. While viewing, the drag that moves it goes
// on to editing.
export function takeSelected(): NoteDrag {
  const last = getEditor()
  return { start: setEditing(last, true), last, steps: 0 }
}

export function isDragOver(drag: NoteDrag): boolean {
  return getEditor() !== drag.last
}

export function dragTo(drag: NoteDrag, steps: number): void {
  drag.steps = steps
  update(() => (steps === 0 ? drag.start : pitchSteps(drag.start, steps)))
  drag.last = getEditor()
}

export function putBack(drag: NoteDrag): void {
  if (!isDragOver(drag)) update(() => drag.start)
}

// How far, in CSS pixels, a finger goes up or down before it moves a note, so
// that one that slips as it taps moves none, and how far at the least for each
// step after.
export const FINGER_START = 16
const FINGER_STEP = 12
// How much further than half a step a finger goes on to the next one, so that
// one that trembles, or rolls as it is lifted, stays at the step it was at.
const STEADY = 0.2

// How many steps a finger has moved a note that has gone `up` pixels, from as
// many as it had before. A step is no shorter than one of the staff is on the
// screen, `stepHeight`, so that the note never outruns the finger.
export function stepsOfFinger(
  up: number,
  before: number,
  stepHeight: number,
): number {
  const past = Math.max(0, Math.abs(up) - (FINGER_START - FINGER_STEP))
  const exact = (Math.sign(up) * past) / Math.max(FINGER_STEP, stepHeight)
  if (Math.abs(exact - before) <= 0.5 + STEADY) return before
  // Never -0, which is no fewer steps than 0.
  return Math.round(exact) + 0
}

// Whether a drag moves what is selected: notes, and not while the selection
// itself is what is being drawn.
function isMovable(editor: Editor): boolean {
  const { mode, score, selection } = editor
  const { name } = (mode.name === 'view' && mode.touched) || mode
  const head = selection?.head
  return (
    (name === 'normal' || name === 'notes') &&
    !holdsSelecting(editor) &&
    head !== undefined &&
    hasEvent(score, head) &&
    eventAt(score, head).notes.length > 0
  )
}

// Whether a finger is on what is selected, where a drag moves that.
export function isOnMovable(under: Under, point: Point): boolean {
  const editor = getEditor()
  return (
    isMovable(editor) &&
    selected(editor).some((ref) => under.awayFrom(ref, point) <= FINGER_REACH)
  )
}

// The pitches that a finger holds: of the one picked note, or else of all of
// the note or chord the selection ends at.
function heldPitches(editor: Editor): Pitch[] {
  const picked = pickedNote(editor)
  if (picked) return [picked.note]
  const head = editor.selection?.head
  return head && hasEvent(editor.score, head)
    ? eventAt(editor.score, head).notes
    : []
}

function heldName(): string {
  return heldPitches(getEditor()).map(pitchName).join(' ')
}

// How hard a note that a finger passes is struck, of 127: under a note that is
// played.
const SOFT = 40

function soundSoftly(editor: Editor): void {
  const head = editor.selection?.head
  if (!head) return
  const part = partAt(editor.score, head.part)
  const timbre = { instrument: part.instrument, sound: soundOf(part) }
  audition(heldPitches(editor), timbre, SOFT)
}

// Moves what a finger holds as far as the finger has gone `up`, and sounds each
// pitch as it comes to it. `stepHeight` is how far one step of the staff is on
// the screen.
export function followFinger(
  drag: NoteDrag,
  up: number,
  stepHeight: number,
): void {
  const steps = stepsOfFinger(up, drag.steps, stepHeight)
  if (steps === drag.steps) return
  const before = heldName()
  dragTo(drag, steps)
  if (heldName() !== before) soundSoftly(getEditor())
}

// How far over a finger the name of the note it moves stands, in CSS pixels,
// clear of the fingertip, and how far from the sides of the screen. Where there
// is no room over the finger the name is as far beside it.
const NAME_AWAY = 76
const NAME_MARGIN = 44
// Says the name of what a finger holds where the finger does not hide it.
export function namePassing(
  name: HTMLElement,
  { clientX, clientY }: Point,
): void {
  const isRoomOver = clientY - NAME_AWAY >= NAME_MARGIN
  const aside = clientX < innerWidth / 2 ? NAME_AWAY : -NAME_AWAY
  const x = isRoomOver ? clientX : clientX + aside
  name.textContent = heldName()
  name.style.left = `${Math.min(innerWidth - NAME_MARGIN, Math.max(NAME_MARGIN, x))}px`
  name.style.top = `${isRoomOver ? clientY - NAME_AWAY : clientY}px`
  name.hidden = false
}
