// What is laid over the drawn score: the selection, the writing cursor, and
// the marks of its issues.

import {
  clefOf,
  cursorAt,
  eventAt,
  isCompared,
  partAt,
  staffLine,
  type EventRef,
  type Score,
} from '@gakufu/core'
import { type Box, type ScoreView } from '@gakufu/render'
import { currentIssue, tagClass, TAGS } from './issueActions.ts'
import {
  hasEvent,
  measuresCompared,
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
import { isUnsureKind, issuesOf, type Issue } from './issues.ts'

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

// How far the ring round a measure that is compared reaches past its staves, for
// the notes that stand over and under them, as a share of a staff's height.
const COMPARING_PAST = 0.75

// How far apart two tags on one measure stand, one over the other, in CSS
// pixels.
const TAG_STEP = 18

// A mark over a measure for an issue: a word for its kind, and the
// whole of what is wrong for whoever points at it. A press goes to it. The
// word stands at the foot of its button, which a finger has more of.
function tag(
  issue: Issue,
  at: { left: number; top: number },
  level: number,
  isCurrent: boolean,
  onPress: (issue: Issue) => void,
): HTMLButtonElement {
  const element = document.createElement('button')
  const word = document.createElement('span')
  word.className = tagClass(issue.kind) + (isCurrent ? ' current' : '')
  word.textContent = TAGS[issue.kind]
  element.className = 'issue-mark'
  element.append(word)
  element.title = issue.says
  element.setAttribute('aria-label', issue.says)
  // The keys stay with the score, which has its own for going through the
  // issues.
  element.tabIndex = -1
  element.style.left = `${at.left}px`
  element.style.top = `${at.top - TAG_STEP * level}px`
  element.addEventListener('pointerdown', (event) => {
    event.preventDefault()
    event.stopPropagation()
  })
  element.addEventListener('click', (event) => {
    event.stopPropagation()
    onPress(issue)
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

// How far the band over a staff reaches past its lines and the note, in CSS
// pixels, which leaves the note clear of its foot.
const BAND_PAST = 7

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

// What is marked for a selected note, whose own box is given. While viewing
// it is a band over all of its staff, to be found at a glance on a full page.
// While editing it is the note alone, since a key changes no more than that.
function markedBox(
  view: ScoreView,
  editor: Editor,
  ref: EventRef,
  note: Box,
): Box {
  const staff =
    editor.mode.name === 'view'
      ? view.cursorBox(cursorAt(editor.score, ref), true)
      : undefined
  if (!staff) return note
  const top = Math.min(note.top, staff.top)
  const bottom = Math.max(note.top + note.height, staff.top + staff.height)
  return {
    ...note,
    top: top - BAND_PAST,
    height: bottom - top + 2 * BAND_PAST,
  }
}

// All the staves of a measure, with what stands over and under them.
function wholeMeasure(
  view: ScoreView,
  score: Score,
  measure: number,
  onlyIfDrawn: boolean,
): Box | undefined {
  const boxes = score.parts.flatMap(({ staves }, part) =>
    staves.flatMap(
      (_, staff) =>
        view.measureBox({ part, staff, measure }, onlyIfDrawn) ?? [],
    ),
  )
  const [first] = boxes
  const last = boxes.at(-1)
  if (!first || !last) return undefined
  const past = first.height * COMPARING_PAST
  return {
    ...first,
    top: first.top - past,
    height: last.top + last.height - first.top + 2 * past,
  }
}

// While a score is compared with its page, each measure that is ticked has a ✓
// under its end, and those that are compared now are ringed whole. Returns the
// last of these.
function markCompared(
  view: ScoreView,
  editor: Editor,
  reveal: boolean,
  marks: HTMLElement[],
): HTMLElement | undefined {
  const { score } = editor
  const compared = measuresCompared(editor)
  const last = compared.at(-1)
  let focus: HTMLElement | undefined
  for (const measure of compared) {
    const isLast = measure === last
    const box = wholeMeasure(view, score, measure, !isLast || !reveal)
    if (!box) continue
    const mark = marker('comparing', box)
    if (isLast) focus = mark
    marks.push(mark)
  }
  if (last === undefined) return undefined
  for (const measure of score.measures.keys()) {
    const box =
      isCompared(score, measure) && wholeMeasure(view, score, measure, true)
    if (!box) continue
    const mark = marker('tick', {
      left: box.left + box.width,
      top: box.top + box.height,
      width: 0,
      height: 0,
    })
    mark.textContent = '✓'
    marks.push(mark)
  }
  return focus
}

// Whether what is selected is only where comparing has gone by itself, so that
// the ring round its measures says all of it, and no mark lies on a note that is
// to be read.
function isRingEnough({ comparing, mode, selection }: Editor): boolean {
  if (comparing !== 'on' || mode.name !== 'view' || mode.touched) return false
  return selection?.anchor.event === 0 && selection.head.event === 0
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
  // What a press on the mark of an issue does.
  onIssue: (issue: Issue) => void,
): void {
  const marks: HTMLElement[] = []
  const compared = markCompared(view, editor, reveal, marks)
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
  const isMarked = editor.mode.name !== 'measures' && !isRingEnough(editor)
  const notes = isMarked ? selected(editor) : []
  for (const ref of notes) {
    const isHead = ref.measure === head?.measure && ref.event === head.event
    const box = view.eventBox(ref, !isHead || !reveal)
    if (!box) continue
    const mark = marker('selected', markedBox(view, editor, ref, box), 3)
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
  // Each issue has a tag on its measures, and a tint over a
  // measure that is unsure. A score with no issues has none to draw.
  const current = currentIssue(editor)
  const tagged = new Map<number, number>()
  for (const issue of issuesOf(editor.score)) {
    let measure: number | undefined
    for (const at of issue.at) {
      const box = view.measureBox(at, true)
      if (!box) continue
      if (isUnsureKind(issue.kind)) marks.push(marker('unsure', box, 4))
      // One tag for a measure, on the first of its staves the line is for.
      if (at.measure === measure) continue
      measure = at.measure
      const level = tagged.get(measure) ?? 0
      tagged.set(measure, level + 1)
      const left = view.markLeft(at) ?? box.left
      const corner = { left, top: box.top }
      marks.push(tag(issue, corner, level, issue === current, onIssue))
    }
  }
  overlay.replaceChildren(...marks)
  // All of a measure that is compared is to be seen, with no line of music half
  // in sight in its place.
  if (reveal && compared) compared.scrollIntoView({ block: 'center' })
  else if (reveal)
    focus?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}
