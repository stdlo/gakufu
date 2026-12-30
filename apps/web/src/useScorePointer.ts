// What a mouse, a finger, and a pen do on the music: a press selects, or with
// a mouse writes, a drag selects a run or moves the note it started on, and a
// finger that rests selects on to a note.

import { cursorAt, type EventRef } from '@gakufu/core'
import type { Hit, ScoreView, Written } from '@gakufu/render'
import { scaleOf } from '@gakufu/render/scale'
import { useEffect, useRef, type RefObject } from 'react'
import { pitchSteps } from './changes.ts'
import {
  goToWrite,
  headAt,
  pick,
  pickToWriteOver,
  pressOn,
  tapOn,
} from './chordNotes.ts'
import {
  holdsSelecting,
  isPrinted,
  NORMAL,
  sameEvent,
  type EditingMode,
  type Editor,
} from './editor.ts'
import { placeNote } from './entry.ts'
import { touch } from './modes.ts'
import { linesOf } from './overlay.ts'
import {
  restOn,
  select,
  selectMeasure,
  selectMeasureTowards,
  selectTowards,
} from './selection.ts'
import { getEditor, update, useEditor } from './store.ts'
import { openText } from './verseText.ts'

// A place on the screen, as a mouse or pointer event gives it.
type Point = { clientX: number; clientY: number }

// A finger or a pen on the score, from when it comes down.
type Contact = {
  pointerId: number
  x: number
  y: number
  time: number
  hasMoved: boolean
  isSelecting: boolean
}

// A mouse that is down on the music: where it went down, and what its drag
// does, which is undecided while it is on a note's head and has gone nowhere
// yet. A drag up or down from a head moves the note by steps, each from
// `start`, the editor as the press left it, so the whole drag is one step
// for Undo. `last` is the editor as the drag left it: once something else
// has changed that, the drag is over.
type MouseDrag = {
  x: number
  y: number
  kind: 'undecided' | 'pitch' | 'run'
  stepHeight: number
  start: Editor
  last: Editor
  steps: number
}

// How far, in CSS pixels, a finger or a mouse goes sideways before it is
// selecting notes and not pressing one.
const DRAG_START = 10
// How far a mouse goes up or down, besides a whole step of the staff, before
// it is moving the note it is on, so that a click that wobbles moves none.
const PITCH_DRAG_START = 8
// How far beside a note's drawing a press is still on its head.
const HEAD_REACH = 3
// How far from a note's head a finger is still on it while writing.
const FINGER_REACH = 12
// How far from a note or a staff a finger is still on it while viewing, where
// a tap on the empty page puts the bars away.
const PAGE_REACH = 14
// How long, in milliseconds, a finger rests on a note to select on to it, as
// a click with Shift does.
const REST_MS = 500
// Two taps on one note within this many milliseconds are a double tap.
const DOUBLE_TAP_MS = 350

// The mode that changes what is written at a note besides its pitch.
function modeOf({ kind, verse = 1 }: Written): EditingMode {
  if (kind === 'word') return { name: 'lyrics', verse }
  if (kind === 'chordSymbol') return { name: 'chords' }
  return { name: 'fingers', otherSide: false }
}

// The event a pointer is on: in Notes mode the nearest one in the voice
// being written, and otherwise the nearest one in any voice that is
// printed.
function refAt(hit: Hit, inVoice: number | undefined): EventRef | undefined {
  const { score, mode } = getEditor()
  const { part, staff, measure } = hit
  const found = hit.events
    .map((nearest, voice) => nearest && { ...nearest, voice })
    .filter((nearest) => nearest !== undefined)
    .filter((nearest) => inVoice === undefined || nearest.voice === inVoice)
    .filter(
      ({ voice, event }) =>
        mode.name === 'notes' ||
        isPrinted(score, { part, staff, measure, voice, event }),
    )
    .toSorted((a, b) => a.distance - b.distance)[0]
  if (!found) return undefined
  return { part, staff, measure, voice: found.voice, event: found.event }
}

// Selects from what is selected to what the pointer has been drawn to. While
// selecting is held on, what is selected stays wherever the pointer goes.
function extendTo(hit: Hit | undefined): void {
  const { selection, mode } = getEditor()
  const anchor = selection?.anchor
  // Whole measures are selected whatever voices they have.
  const voice = mode.name === 'measures' ? undefined : anchor?.voice
  const to = hit && anchor && refAt(hit, voice)
  if (!to) return
  update((current) =>
    holdsSelecting(current)
      ? selectTowards(current, to)
      : select(current, to, true),
  )
}

// The handlers for the element that holds the music, and the element that
// marks the note a click would write. `systems` is what the view is drawn in.
export function useScorePointer(props: {
  view: RefObject<ScoreView | undefined>
  systems: RefObject<HTMLElement | null>
}) {
  const { view, systems } = props
  const ghost = useRef<HTMLDivElement>(null)
  const mode = useEditor((editor) => editor.mode.name)
  // Undefined while a mouse is used, and once two fingers are down.
  const contact = useRef<Contact>(undefined)
  const mouseDrag = useRef<MouseDrag>(undefined)
  const lastTap = useRef<{ on: string | undefined; time: number }>({
    on: undefined,
    time: -Infinity,
  })

  // A ghost note is for Notes, which a key may leave with the pointer still
  // over the staff.
  useEffect(() => {
    if (mode !== 'notes' && ghost.current) ghost.current.hidden = true
  }, [mode])

  // Escape puts the note a drag has moved back, and ends the drag. It is
  // caught before the page's own keys, for which it leaves the mode.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const drag = mouseDrag.current
      if (event.key !== 'Escape' || drag?.kind !== 'pitch') return
      event.preventDefault()
      event.stopImmediatePropagation()
      mouseDrag.current = undefined
      if (getEditor() === drag.last) update(() => drag.start)
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [])

  function pointIn(point: Point): { x: number; y: number } | undefined {
    if (!systems.current) return undefined
    const { left, top } = systems.current.getBoundingClientRect()
    const scale = scaleOf(systems.current)
    return {
      x: (point.clientX - left) / scale,
      y: (point.clientY - top) / scale,
    }
  }

  function hitAt(point: Point): Hit | undefined {
    const at = pointIn(point)
    return at && view.current?.hit(at.x, at.y)
  }

  // The note whose head a press is on. A mouse is on it nearly as far as it is
  // drawn, so that a click on the next line or space writes there. A finger,
  // which writes nothing there, has more.
  function headUnder(
    event: React.MouseEvent,
    hit: Hit,
  ): { ref: EventRef; note: number } | undefined {
    const editor = getEditor()
    const at = pointIn(event)
    const { part, staff, measure } = hit
    const isFinger = contact.current !== undefined
    // The voice being written comes first where two have a note there.
    const voices = hit.events
      .map((_, voice) => voice)
      .toSorted(
        (a, b) =>
          Number(b === editor.cursor.voice) - Number(a === editor.cursor.voice),
      )
    for (const voice of voices) {
      const event = hit.events[voice]?.event
      if (event === undefined || !at) continue
      const ref = { part, staff, measure, voice, event }
      const box = view.current?.eventBox(ref, true)
      if (!box || !isPrinted(editor.score, ref)) continue
      const across = isFinger ? FINGER_REACH : HEAD_REACH
      const step = stepHeightAt(ref)
      const up = isFinger ? Math.max(FINGER_REACH, step) : step * 0.75
      const isBeside =
        at.x < box.left - across || at.x > box.left + box.width + across
      if (isBeside) continue
      const away = linesOf(editor, ref).map((line) =>
        Math.abs((view.current?.staffLineY(ref, line) ?? Infinity) - at.y),
      )
      const nearest = Math.min(...away)
      if (nearest <= up) return { ref, note: away.indexOf(nearest) }
    }
    return undefined
  }

  // Selects the note at a click or a tap. In Notes mode a click writes one
  // where there is no head under it, which the ghost note has shown. A tap,
  // which nothing shows the place of, only says where the piano's keys write.
  function press(event: React.MouseEvent) {
    const hit = hitAt(event)
    const editor = getEditor()
    const typing = document.activeElement
    if (typing instanceof HTMLInputElement) {
      // A click on the note a lyric or chord symbol is being typed at
      // leaves its box be. One anywhere else keeps what was typed before
      // the selection moves from the note; the mode stays, so the box
      // opens again on the note clicked.
      const at = hit && refAt(hit, undefined)
      const head = editor.selection?.head
      if (at && head && sameEvent(at, head)) return
      typing.blur()
    }
    if (!hit) return
    if (editor.mode.name === 'notes') {
      const head = headUnder(event, hit)
      if (head) {
        update((current) => pickToWriteOver(current, head.ref, head.note))
        return
      }
      const ref = refAt(hit, editor.cursor.voice)
      const { part, staff, measure } = hit
      const at = ref
        ? cursorAt(editor.score, ref)
        : { part, staff, measure, voice: editor.cursor.voice, tick: 0 }
      update((current) =>
        contact.current
          ? goToWrite(current, at)
          : placeNote(current, at, hit.staffLine),
      )
      return
    }
    const ref = refAt(hit, undefined)
    if (!ref) return
    // With Shift, or while selecting is held on, the selection goes on to
    // the press, along its own staff.
    if (event.shiftKey || holdsSelecting(editor)) {
      return update((current) => selectTowards(current, ref))
    }
    const pressing = contact.current ? tapOn : pressOn
    update((current) =>
      pressing(current, ref, linesOf(current, ref), hit.staffLine),
    )
  }

  // Selects the whole measure of the note at a double click or tap, or while
  // selecting is held on, goes on to all of it.
  function pressTwice(event: React.MouseEvent) {
    const hit = hitAt(event)
    const ref = hit && refAt(hit, undefined)
    if (!ref || getEditor().mode.name === 'notes') return
    update((current) =>
      holdsSelecting(current)
        ? selectMeasureTowards(current, ref)
        : selectMeasure(select(current, ref)),
    )
  }

  // Whether a mouse is on the head of a note, and not only nearest to it.
  function isOnHead(event: React.MouseEvent): boolean {
    const at = pointIn(event)
    const hit = hitAt(event)
    const ref = hit && refAt(hit, undefined)
    const box = ref && view.current?.eventBox(ref, true)
    if (!at || !box) return false
    const isBeside =
      at.x < box.left - HEAD_REACH || at.x > box.left + box.width + HEAD_REACH
    const lines = linesOf(getEditor(), ref)
    return !isBeside && headAt(lines, hit.staffLine) !== undefined
  }

  // How far one step of the selected note's staff is, in the music's own
  // pixels.
  function stepHeightAt(ref: EventRef): number {
    const top = view.current?.staffLineY(ref, 0)
    const next = view.current?.staffLineY(ref, 1)
    return top === undefined || next === undefined ? 0 : next - top
  }

  // What a drag of the mouse does: from a note's head in Normal, up or down
  // moves the note, and anything else selects a run, as every drag does while
  // selecting is held on.
  function dragFrom(event: React.MouseEvent): MouseDrag {
    const editor = getEditor()
    const head = editor.selection?.head
    const stepHeight =
      editor.mode.name === 'normal' &&
      !event.shiftKey &&
      !holdsSelecting(editor) &&
      head &&
      isOnHead(event)
        ? stepHeightAt(head)
        : 0
    return {
      x: event.clientX,
      y: event.clientY,
      kind: stepHeight > 0 ? 'undecided' : 'run',
      stepHeight,
      start: editor,
      last: editor,
      steps: 0,
    }
  }

  // Moves the note a mouse went down on by as many steps as the mouse has
  // gone up or down, or selects a run once the mouse has gone sideways.
  function onDrag(event: React.PointerEvent, drag: MouseDrag) {
    if (drag.kind !== 'run' && getEditor() !== drag.last) {
      mouseDrag.current = undefined
      return
    }
    const across = Math.abs(event.clientX - drag.x)
    const along = Math.abs(event.clientY - drag.y)
    const steps = Math.trunc((drag.y - event.clientY) / drag.stepHeight)
    if (drag.kind === 'undecided') {
      const isUpOrDown = along >= PITCH_DRAG_START && along > across
      if (isUpOrDown && steps !== 0) drag.kind = 'pitch'
      else if (across >= DRAG_START) drag.kind = 'run'
    }
    if (drag.kind === 'run') return extendTo(hitAt(event))
    if (drag.kind === 'undecided' || steps === drag.steps) return
    drag.steps = steps
    update(() => (steps === 0 ? drag.start : pitchSteps(drag.start, steps)))
    drag.last = getEditor()
  }

  function onPointerDown(event: React.PointerEvent) {
    contact.current = undefined
    mouseDrag.current = undefined
    const { name } = getEditor().mode
    // A lyric or chord box keeps the keyboard through a press on the
    // music, which only moves it.
    if (name === 'lyrics' || name === 'chords') event.preventDefault()
    // A second finger makes the music larger, and the first then does nothing
    // more.
    if (event.button !== 0 || !event.isPrimary) return
    if (event.pointerType === 'mouse') {
      press(event)
      // A drag in a text box selects its letters.
      if (name === 'notes' || event.target instanceof HTMLInputElement) return
      mouseDrag.current = dragFrom(event)
      // The drag goes on, and is seen to end, outside the music too.
      event.currentTarget.setPointerCapture(event.pointerId)
      return
    }
    // A finger or a pen that comes down may be about to scroll, so it does
    // nothing until the browser calls it a click, or until it is lifted
    // where it rested.
    contact.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      time: event.timeStamp,
      hasMoved: false,
      isSelecting: false,
    }
  }

  // A run drawn while viewing is offered what a tapped note is, once the
  // finger is off it, so that nothing moves under the finger. What was said of
  // the run stays.
  function offerRun() {
    const { mode, notice } = getEditor()
    if (!contact.current?.isSelecting || mode.name !== 'view') return
    update((editor) => ({ ...touch(editor, NORMAL), notice }))
  }

  // A finger lifted from a note it rested on, while editing, selects on to
  // it from what is selected.
  function onPointerUp(event: React.PointerEvent) {
    const from = contact.current
    if (from?.pointerId !== event.pointerId) return
    offerRun()
    const { name } = getEditor().mode
    const isResting =
      !from.hasMoved &&
      !from.isSelecting &&
      event.timeStamp - from.time >= REST_MS
    if (!isResting || name === 'view' || name === 'notes') return
    const hit = hitAt({ clientX: from.x, clientY: from.y })
    const ref = hit && refAt(hit, undefined)
    if (!ref) return
    from.isSelecting = true
    update((current) => restOn(current, ref))
  }

  // What a tap is on, so that two taps are known to be on one thing: the
  // note or rest, and which head of a chord. Two quick taps on two heads
  // of one chord pick one and then the other.
  function tappedOn(event: React.MouseEvent): string | undefined {
    const hit = hitAt(event)
    const ref = hit && refAt(hit, undefined)
    if (!hit || !ref) return undefined
    const head = headAt(linesOf(getEditor(), ref), hit.staffLine)
    return JSON.stringify([ref, head])
  }

  // Whether a finger is on a note or a staff, and not on the page round them.
  function isOnMusic(event: React.MouseEvent): boolean {
    const at = pointIn(event)
    const hit = hitAt(event)
    const ref = hit && refAt(hit, undefined)
    if (!at || !ref) return false
    const boxes = [
      view.current?.eventBox(ref, true),
      view.current?.measureBox(ref, true),
    ]
    return boxes.some(
      (box) =>
        box !== undefined &&
        at.x >= box.left - PAGE_REACH &&
        at.x <= box.left + box.width + PAGE_REACH &&
        at.y >= box.top - PAGE_REACH &&
        at.y <= box.top + box.height + PAGE_REACH,
    )
  }

  // Whether a tap is the second of two on one thing. It is found here and not
  // left to a double click, since a phone's browser may keep double taps for
  // zooming.
  function isSecondTap(event: React.MouseEvent): boolean {
    const { timeStamp: time } = event
    const on = tappedOn(event)
    const last = lastTap.current
    lastTap.current = { on, time }
    return (
      on !== undefined && on === last.on && time - last.time < DOUBLE_TAP_MS
    )
  }

  // How far a point is from the box round a note, with its stem.
  function awayFrom(ref: EventRef, at: { x: number; y: number }): number {
    const box = view.current?.eventBox(ref, true)
    if (!box) return Infinity
    const across = Math.max(box.left - at.x, at.x - box.left - box.width, 0)
    const along = Math.max(box.top - at.y, at.y - box.top - box.height, 0)
    return Math.hypot(across, along)
  }

  // The word, chord symbol, or finger that a tap is on: the nearest within a
  // finger's reach, where no note is nearer.
  function writtenAt(event: React.MouseEvent): Written | undefined {
    const at = pointIn(event)
    const found = at && view.current?.written(at.x, at.y)
    if (!found || found.distance > FINGER_REACH) return undefined
    const hit = hitAt(event)
    const ref = hit && refAt(hit, undefined)
    return ref && awayFrom(ref, at) < found.distance ? undefined : found
  }

  // Goes on to change something else with a finger, with what is typed kept
  // first.
  function goOnTo(change: (editor: Editor) => Editor): void {
    const typing = document.activeElement
    if (typing instanceof HTMLInputElement) typing.blur()
    update(change)
  }

  // While something is changed, a tap on what is written at a note changes
  // that, and one on a note's head the note, whatever was being changed. It
  // stays with what is being changed while notes are written, while selecting
  // is held on, and while the verses are typed as text, where a tap finds a
  // note's place in it. Says whether it went on.
  function goesOn(event: React.MouseEvent): boolean {
    const editor = getEditor()
    const { name } = editor.mode
    const stays =
      name === 'view' ||
      name === 'notes' ||
      holdsSelecting(editor) ||
      openText(editor) !== undefined
    if (stays) return false
    const written = writtenAt(event)
    if (written) {
      goOnTo((current) =>
        select({ ...current, mode: modeOf(written) }, written.ref),
      )
      return true
    }
    const hit = hitAt(event)
    const head = hit && headUnder(event, hit)
    if (!head || name === 'normal') return false
    goOnTo((current) => pick({ ...current, mode: NORMAL }, head.ref, head.note))
    return true
  }

  function onClick(event: React.MouseEvent) {
    // A mouse has already pressed, and a drag has selected.
    if (!contact.current || contact.current.isSelecting) return
    if (getEditor().mode.name === 'view') {
      const written = writtenAt(event)
      if (written) {
        event.stopPropagation()
        update((editor) => touch(select(editor, written.ref), modeOf(written)))
        return
      }
      if (!isOnMusic(event)) return
      // What the page round the music does at a tap is not done as well.
      event.stopPropagation()
      const isTwice = isSecondTap(event)
      if (isTwice) pressTwice(event)
      else press(event)
      update((editor) =>
        touch(
          editor,
          isTwice ? { name: 'measures', staves: 'one' } : { name: 'normal' },
        ),
      )
      return
    }
    const isTwice = isSecondTap(event)
    if (goesOn(event)) return
    if (isTwice && getEditor().mode.name !== 'notes') pressTwice(event)
    else press(event)
  }

  function onDoubleClick(event: React.MouseEvent) {
    // A double tap was already found by its clicks.
    if (!contact.current) pressTwice(event)
  }

  // A finger drawn sideways selects from the note it came down on to the
  // one it is over, or while selecting is held on, from what is selected. Up
  // and down, it scrolls the page.
  function onContactMove(event: React.PointerEvent, from: Contact) {
    const across = Math.abs(event.clientX - from.x)
    const along = Math.abs(event.clientY - from.y)
    if (Math.max(across, along) >= DRAG_START) from.hasMoved = true
    if (getEditor().mode.name === 'notes') return
    if (!from.isSelecting) {
      if (across < DRAG_START || across < along) return
      const start = hitAt({ clientX: from.x, clientY: from.y })
      const ref = start && refAt(start, undefined)
      if (!ref) return
      from.isSelecting = true
      update((current) =>
        holdsSelecting(current) ? current : select(current, ref),
      )
    }
    extendTo(hitAt(event))
  }

  // In Notes mode, a ghost note shows where a click would put one. On a head
  // that is there, a click selects it and there is none, nor is there one for
  // a pen held over the page, whose tap writes nothing.
  function showGhost(event: React.PointerEvent) {
    const editor = getEditor()
    const mark = ghost.current
    if (!mark) return
    const hit = editor.mode.name === 'notes' ? hitAt(event) : undefined
    const isWriting = hit !== undefined && !headUnder(event, hit)
    const ref = isWriting ? refAt(hit, editor.cursor.voice) : undefined
    const box = ref && view.current?.eventBox(ref)
    const y = hit && view.current?.staffLineY(hit, hit.staffLine)
    mark.hidden = !box || y === undefined
    if (box && y !== undefined) {
      mark.style.left = `${box.left + box.width / 2}px`
      mark.style.top = `${y}px`
    }
  }

  function onPointerMove(event: React.PointerEvent) {
    // A pen held over the screen moves as a mouse does.
    if (event.pointerType !== 'mouse' && event.buttons !== 0) {
      if (contact.current?.pointerId === event.pointerId) {
        onContactMove(event, contact.current)
      }
      return
    }
    if (event.pointerType === 'mouse') showGhost(event)
    if (mouseDrag.current) onDrag(event, mouseDrag.current)
  }

  const handlers = {
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onClick,
    onDoubleClick,
    // However a mouse's drag ends, its capture is lost.
    onLostPointerCapture: () => {
      mouseDrag.current = undefined
    },
    onPointerCancel: () => {
      offerRun()
      contact.current = undefined
    },
    // A finger resting on a note selects, and opens no menu of the
    // browser's.
    onContextMenu: (event: React.MouseEvent) => {
      if (contact.current) event.preventDefault()
    },
    onPointerLeave: () => {
      if (ghost.current) ghost.current.hidden = true
    },
  }
  return { ghost, handlers }
}
