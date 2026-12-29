// What is laid over the drawn score: the selection, the writing cursor, and
// the marks for what is left to check.

import {
  clefOf,
  cursorAt,
  eventAt,
  partAt,
  staffLine,
  type EventRef,
} from '@gakufu/core'
import { type Box, type ScoreView } from '@gakufu/render'
import { currentCheck, tagClass, TAGS } from './checking.ts'
import {
  hasEvent,
  pickedNote,
  selected,
  selectedMeasures,
  type Editor,
} from './editor.ts'
import { stackedOn } from './entry.ts'
import {
  fingerPlace,
  numbersNearer,
  sideAt,
  type FingerPlace,
} from './fingers.ts'
import { writtenPitchAt } from './octaveLineChanges.ts'
import { isUnsureKind, toCheck, type Check } from './toCheck.ts'

export function place(element: HTMLElement, box: Box, pad = 0): void {
  element.style.left = `${box.left - pad}px`
  element.style.top = `${box.top - pad}px`
  element.style.width = `${box.width + 2 * pad}px`
  element.style.height = `${box.height + 2 * pad}px`
}

function marker(className: string, box: Box, pad = 0): HTMLDivElement {
  const element = document.createElement('div')
  element.className = className
  place(element, box, pad)
  return element
}

// How far apart two tags on one measure stand, one over the other, in CSS
// pixels.
const TAG_STEP = 18

// A mark over a measure for a thing to check: a word for its kind, and the
// whole of what is wrong for whoever points at it. A press goes to it. The
// word stands at the foot of its button, which a finger has more of.
function tag(
  check: Check,
  at: { left: number; top: number },
  level: number,
  isCurrent: boolean,
  onPress: (check: Check) => void,
): HTMLButtonElement {
  const element = document.createElement('button')
  const word = document.createElement('span')
  word.className = tagClass(check.kind) + (isCurrent ? ' current' : '')
  word.textContent = TAGS[check.kind]
  element.className = 'check-mark'
  element.append(word)
  element.title = check.says
  element.setAttribute('aria-label', check.says)
  // The keys stay with the score, which has its own for going through
  // what is to check.
  element.tabIndex = -1
  element.style.left = `${at.left}px`
  element.style.top = `${at.top - TAG_STEP * level}px`
  element.addEventListener('pointerdown', (event) => {
    event.preventDefault()
    event.stopPropagation()
  })
  element.addEventListener('click', (event) => {
    event.stopPropagation()
    onPress(check)
  })
  return element
}

// The side of the empty box that shows where a finger will go, and how
// far it stands from the note or the staff, in CSS pixels.
const SLOT_SIZE = 14
const SLOT_GAP = 6

// Where the next finger of a note will stand, nearly: outside the staff
// and the note on the side a piano's hand has its numbers, and left of
// its head for a guitar's fretting finger. A rest and a recorder's note
// take none, and with `onlyIfDrawn` neither does a note whose system is
// not drawn.
function slotBox(
  view: ScoreView,
  editor: Editor,
  { at, note: index }: FingerPlace,
  onlyIfDrawn: boolean,
): Box | undefined {
  const { instrument } = partAt(editor.score, at.part)
  const note = view.eventBox(at, onlyIfDrawn)
  const staff = view.cursorBox(cursorAt(editor.score, at), onlyIfDrawn)
  const line = linesOf(editor, at)[index]
  if (!note || !staff || line === undefined || instrument === 'recorder') {
    return undefined
  }
  const size = { width: SLOT_SIZE, height: SLOT_SIZE }
  if (instrument === 'guitar') {
    const head = view.staffLineY(at, line) ?? note.top
    return {
      left: note.left - SLOT_SIZE - SLOT_GAP,
      top: head - SLOT_SIZE / 2,
      ...size,
    }
  }
  const left = note.left + (note.width - SLOT_SIZE) / 2
  const out = numbersNearer(editor, { at, note: index }) * SLOT_SIZE
  const top =
    sideAt(editor, at) === 'above'
      ? Math.min(note.top, staff.top) - SLOT_GAP - SLOT_SIZE - out
      : Math.max(note.top + note.height, staff.top + staff.height) +
        SLOT_GAP +
        out
  return { left, top, ...size }
}

// The staff lines an event's notes are written on, lowest note first: under
// its clef, and under an octave line away from where they sound.
export function linesOf(editor: Editor, ref: EventRef): number[] {
  if (!hasEvent(editor.score, ref)) return []
  const clef = clefOf(editor.score, ref)
  const at = cursorAt(editor.score, ref)
  return eventAt(editor.score, ref).notes.map((note) =>
    staffLine(clef, writtenPitchAt(editor.score, at, note)),
  )
}

// How high the mark round one picked note of a chord is, in CSS pixels.
const PICKED_HEIGHT = 12

// Where the one picked note of the selected chord is drawn, if its system
// is.
function pickedBox(view: ScoreView, editor: Editor): Box | undefined {
  const one = pickedNote(editor)
  if (!one) return undefined
  const line = linesOf(editor, one.at)[one.place]
  const chord = view.eventBox(one.at, true)
  if (!chord || line === undefined) return undefined
  const y = view.staffLineY(one.at, line)
  if (y === undefined) return undefined
  return {
    left: chord.left - 3,
    top: y - PICKED_HEIGHT / 2,
    width: chord.width + 6,
    height: PICKED_HEIGHT,
  }
}

// Lays the selection and the writing cursor over the drawn score. The
// notation itself is not touched, so moving through a score draws
// nothing but these boxes. With `reveal`, what the editor is at is scrolled
// to, and its system drawn for that. Without it, nothing is drawn: what
// is on a system far from the screen is laid over it when it comes near.
export function drawOverlay(
  view: ScoreView,
  overlay: HTMLElement,
  editor: Editor,
  reveal: boolean,
  // What a press on a mark for a thing to check does.
  onCheck: (check: Check) => void,
): void {
  const marks: HTMLElement[] = []
  const head = editor.selection?.head
  let focus: HTMLElement | undefined
  // In Measures the selected measures are boxed whole, and in every other
  // mode each selected note is marked.
  for (const ref of selectedMeasures(editor)) {
    const isHead = ref.staff === head?.staff && ref.measure === head.measure
    const box = view.measureBox(ref, !isHead || !reveal)
    if (!box) continue
    const mark = marker('measure', box, 2)
    if (isHead) focus = mark
    marks.push(mark)
  }
  const notes = editor.mode.name === 'measures' ? [] : selected(editor)
  for (const ref of notes) {
    const isHead = ref.measure === head?.measure && ref.event === head.event
    const box = view.eventBox(ref, !isHead || !reveal)
    if (!box) continue
    const mark = marker('selected', box, 3)
    if (isHead) focus = mark
    marks.push(mark)
  }
  const picked = pickedBox(view, editor)
  if (picked) marks.push(marker('picked', picked))
  if (editor.mode.name === 'notes') {
    // While stacking, the cursor carries a plus sign, and stands at the note
    // or chord the next note goes into.
    const onto = stackedOn(editor)
    const box = view.cursorBox(
      onto ? cursorAt(editor.score, onto) : editor.cursor,
      !reveal,
    )
    if (box) {
      focus = marker(
        editor.mode.stacking ? 'cursor stacking' : 'cursor',
        box,
        6,
      )
      marks.push(focus)
    }
  }
  const place = fingerPlace(editor)
  const slot = place && slotBox(view, editor, place, !reveal)
  if (slot) marks.push(marker('slot', slot))
  // Each thing to check has a tag on its measures, and a tint over a
  // measure that is unsure. A score with nothing to check has none to draw.
  const checking = currentCheck(editor)
  const tagged = new Map<number, number>()
  for (const check of toCheck(editor.score)) {
    let measure: number | undefined
    for (const at of check.at) {
      const box = view.measureBox(at, true)
      if (!box) continue
      if (isUnsureKind(check.kind)) marks.push(marker('unsure', box, 4))
      // One tag for a measure, on the first of its staves the line is for.
      if (at.measure === measure) continue
      measure = at.measure
      const level = tagged.get(measure) ?? 0
      tagged.set(measure, level + 1)
      const left = view.markLeft(at) ?? box.left
      const corner = { left, top: box.top }
      marks.push(tag(check, corner, level, check === checking, onCheck))
    }
  }
  overlay.replaceChildren(...marks)
  if (reveal) focus?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}
