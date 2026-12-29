import {
  cursorAt,
  eventAt,
  partAt,
  staffLine,
  staffMeasureAt,
  unsureOfTakes,
  type EventRef,
} from '@gakufu/core'
import { ScoreView, type Box, type Hit, type Look } from '@gakufu/render'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  isPrinted,
  EVENT_PLACE,
  hasEvent,
  sameEvent,
  selected,
  selectedMeasures,
  type Editor,
} from './editor.ts'
import { setVerse, toNormal } from './modes.ts'
import { pressOn, select, selectMeasure, selectTowards } from './selection.ts'
import { pitchSteps } from './changes.ts'
import { placeNote } from './entry.ts'
import {
  fingerPlace,
  numbersNearer,
  sideAt,
  type FingerPlace,
} from './fingers.ts'
import { isPlaying, playhead } from './playback.ts'
import { takePlayhead } from './playInTake.ts'
import { PrintedScore } from './PrintedScore.tsx'
import { SCORE_SCALE, useSettings } from './settings.ts'
import { getSource, unsureMeasures, useSource } from './source.ts'
import { getEditor, update, useEditor } from './store.ts'
import { TextEntry } from './TextEntry.tsx'

// A place on the screen, as a mouse or pointer event gives it.
type Point = { clientX: number; clientY: number }

// A finger or a pen on the score, from when it comes down.
type Contact = {
  pointerId: number
  x: number
  y: number
  isSelecting: boolean
}

// A mouse that went down on a note in Normal: where, the editor as the
// press left it, and how far one step of the staff is on the screen. A
// drag up or down moves the note by steps, each from that editor, so the
// whole drag is one step for Undo; a drag sideways selects a run.
type MouseDrag = {
  x: number
  y: number
  editor: Editor
  stepHeight: number
  kind: 'pitch' | 'run' | undefined
  steps: number
}

// How far, in CSS pixels, a finger or a mouse goes sideways before it is
// selecting notes and not pressing one.
const DRAG_START = 10
// How far a mouse goes up or down before it is moving the note it is on.
const PITCH_DRAG_START = 4
// How long, in milliseconds, a finger rests on a note before it selects on
// to it, as a click with Shift does.
const LONG_PRESS_MS = 500
// Two taps this near each other, in milliseconds and CSS pixels, are a
// double tap.
const DOUBLE_TAP_MS = 350
const DOUBLE_TAP_REACH = 30

function place(element: HTMLElement, box: Box, pad = 0): void {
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

// The side of the empty box that shows where a finger will go, and how
// far it stands from the note or the staff, in CSS pixels.
const SLOT_SIZE = 14
const SLOT_GAP = 6

// Where the next finger of a note will stand, nearly: outside the staff
// and the note on the side a piano's hand has its numbers, and left of
// its head for a guitar's fretting finger. A rest and a recorder's note
// take none.
function slotBox(
  view: ScoreView,
  editor: Editor,
  { at, note: index }: FingerPlace,
): Box | undefined {
  const { instrument } = partAt(editor.score, at.part)
  const note = view.eventBox(at)
  const staff = view.cursorBox(cursorAt(editor.score, at))
  const pitch = eventAt(editor.score, at).notes[index]
  if (!note || !staff || !pitch || instrument === 'recorder') return undefined
  const size = { width: SLOT_SIZE, height: SLOT_SIZE }
  if (instrument === 'guitar') {
    const { clef } = staffMeasureAt(editor.score, at)
    const head = view.staffLineY(at, staffLine(clef, pitch)) ?? note.top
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

// The staff lines an event's notes are on, lowest note first.
function linesOf(editor: Editor, ref: EventRef): number[] {
  if (!hasEvent(editor.score, ref)) return []
  const { clef } = staffMeasureAt(editor.score, ref)
  return eventAt(editor.score, ref).notes.map((note) => staffLine(clef, note))
}

// How high the mark round one picked note of a chord is, in CSS pixels.
const PICKED_HEIGHT = 12

// Where the one picked note of the selected chord is drawn.
function pickedBox(view: ScoreView, editor: Editor): Box | undefined {
  const { selection } = editor
  if (selection?.picked === undefined || editor.mode.name !== 'normal') {
    return undefined
  }
  const line = linesOf(editor, selection.head)[selection.picked]
  const chord = view.eventBox(selection.head, true)
  const y =
    line === undefined ? undefined : view.staffLineY(selection.head, line)
  if (!chord || y === undefined) return undefined
  return {
    left: chord.left - 3,
    top: y - PICKED_HEIGHT / 2,
    width: chord.width + 6,
    height: PICKED_HEIGHT,
  }
}

// Lays the selection and the writing cursor over the drawn score. The
// notation itself is not touched, so moving through a score draws
// nothing but these boxes.
function drawOverlay(
  view: ScoreView,
  overlay: HTMLElement,
  editor: Editor,
  reveal: boolean,
): void {
  const marks: HTMLElement[] = []
  const head = editor.selection?.head
  let focus: HTMLElement | undefined
  // In Measures the selected measures are boxed whole, and in every other
  // mode each selected note is marked.
  for (const ref of selectedMeasures(editor)) {
    const isHead = ref.staff === head?.staff && ref.measure === head.measure
    const box = view.measureBox(ref, !isHead)
    if (!box) continue
    const mark = marker('measure', box, 2)
    if (isHead) focus = mark
    marks.push(mark)
  }
  const notes = editor.mode.name === 'measures' ? [] : selected(editor)
  for (const ref of notes) {
    const isHead = ref.measure === head?.measure && ref.event === head.event
    const box = view.eventBox(ref, !isHead)
    if (!box) continue
    const mark = marker('selected', box, 3)
    if (isHead) focus = mark
    marks.push(mark)
  }
  const picked = pickedBox(view, editor)
  if (picked) marks.push(marker('picked', picked))
  if (editor.mode.name === 'notes') {
    const box = view.cursorBox(editor.cursor)
    if (box) {
      // While stacking, the cursor carries a plus sign.
      focus = marker(
        editor.mode.stacking ? 'cursor stacking' : 'cursor',
        box,
        6,
      )
      marks.push(focus)
    }
  }
  const place = fingerPlace(editor)
  const slot = place && slotBox(view, editor, place)
  if (slot) marks.push(marker('slot', slot))
  const source = getSource()
  for (const measure of source ? unsureMeasures(editor.score, source) : []) {
    const box = view.measureBox({ part: 0, staff: 0, measure }, true)
    if (box) marks.push(marker('unsure', box, 4))
  }
  for (const ref of unsureOfTakes(editor.score)) {
    const box = view.measureBox(ref, true)
    if (box) marks.push(marker('unsure', box, 4))
  }
  overlay.replaceChildren(...marks)
  if (reveal) focus?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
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

export function ScoreSurface() {
  const score = useEditor((editor) => editor.score)
  const selection = useEditor((editor) => editor.selection)
  const cursor = useEditor((editor) => editor.cursor)
  const mode = useEditor((editor) => editor.mode)
  // A passed measure loses its tint.
  const source = useSource()
  const sheet = useRef<HTMLDivElement>(null)
  const systems = useRef<HTMLDivElement>(null)
  const overlay = useRef<HTMLDivElement>(null)
  const ghost = useRef<HTMLDivElement>(null)
  const playheadMark = useRef<HTMLDivElement>(null)
  const view = useRef<ScoreView>(undefined)
  const [width, setWidth] = useState(0)
  const settings = useSettings()
  const look = useMemo(
    (): Look => ({
      scale: SCORE_SCALE[settings.scoreSize],
      measureNumbers: settings.measureNumbers === 'shown',
      octaveMarks: settings.octaveMarks === 'shown',
    }),
    [settings.scoreSize, settings.measureNumbers, settings.octaveMarks],
  )
  const title = useEditor((editor) => editor.score.title)
  const composer = useEditor((editor) => editor.score.composer)
  // A ghost note is for Notes, which a key may leave with the pointer still
  // over the staff.
  useEffect(() => {
    if (mode.name !== 'notes' && ghost.current) ghost.current.hidden = true
  }, [mode.name])
  // Where the lyric or chord symbol box goes: the selected note's place,
  // read after the score is drawn.
  const [textBox, setTextBox] = useState<Box>()

  useLayoutEffect(() => {
    const root = systems.current
    const scroller = sheet.current
    if (!root || !scroller) return
    const created = new ScoreView(root, scroller, () => {
      if (overlay.current) {
        drawOverlay(created, overlay.current, getEditor(), false)
      }
    })
    view.current = created
    const observer = new ResizeObserver(() => setWidth(root.clientWidth))
    observer.observe(root)
    return () => {
      observer.disconnect()
      created.destroy()
    }
  }, [])

  useLayoutEffect(() => {
    if (width > 0) view.current?.update(score, width, look)
  }, [score, width, look])

  useLayoutEffect(() => {
    if (width > 0 && view.current && overlay.current) {
      drawOverlay(view.current, overlay.current, getEditor(), true)
    }
  }, [score, width, look, selection, cursor, mode, source])

  useLayoutEffect(() => {
    const isTyping = mode.name === 'lyrics' || mode.name === 'chords'
    const at = isTyping ? selection?.head : undefined
    setTextBox(at && width > 0 ? view.current?.eventBox(at) : undefined)
  }, [mode, selection, score, width, look])

  // While the score plays, a line follows the sound across the staff,
  // and while a take is played in, the click.
  useEffect(() => {
    let frame = requestAnimationFrame(function follow() {
      const mark = playheadMark.current
      const at = takePlayhead() ?? (isPlaying() ? playhead() : undefined)
      const box = at && view.current?.cursorBox(at)
      if (mark) {
        mark.hidden = !box
        if (box) {
          place(mark, box, 8)
          mark.scrollIntoView({ block: 'nearest' })
        }
      }
      frame = requestAnimationFrame(follow)
    })
    return () => cancelAnimationFrame(frame)
  }, [])

  function hitAt(point: Point): Hit | undefined {
    const root = systems.current
    if (!root) return undefined
    const rect = root.getBoundingClientRect()
    return view.current?.hit(
      point.clientX - rect.left,
      point.clientY - rect.top,
    )
  }

  // Undefined while a mouse is used, and once two fingers are down.
  const contact = useRef<Contact>(undefined)
  // Whether the mouse went down on the music.
  const isMouseDown = useRef(false)
  const mouseDrag = useRef<MouseDrag>(undefined)
  const longPress = useRef<number>(undefined)
  const lastTap = useRef({ x: 0, y: 0, time: -Infinity })

  // Selects the note at a click or a tap, or in Notes mode writes one.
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
      const ref = refAt(hit, editor.cursor.voice)
      const { part, staff, measure } = hit
      const at = ref
        ? cursorAt(editor.score, ref)
        : { part, staff, measure, voice: editor.cursor.voice, tick: 0 }
      update((current) => placeNote(current, at, hit.staffLine))
      return
    }
    const ref = refAt(hit, undefined)
    if (!ref) return
    // With Shift the selection goes on to the press, along its own staff.
    if (event.shiftKey) return update((current) => selectTowards(current, ref))
    update((current) =>
      pressOn(current, ref, linesOf(current, ref), hit.staffLine),
    )
  }

  // Selects the whole measure of the note at a double click or tap.
  function pressTwice(event: React.MouseEvent) {
    const hit = hitAt(event)
    const ref = hit && refAt(hit, undefined)
    if (!ref || getEditor().mode.name === 'notes') return
    update((current) => selectMeasure(select(current, ref)))
  }

  function onPointerDown(event: React.PointerEvent) {
    contact.current = undefined
    isMouseDown.current = false
    // A lyric or chord box keeps the keyboard through a press on the
    // music, which only moves it.
    if (mode.name === 'lyrics' || mode.name === 'chords') {
      event.preventDefault()
    }
    // A second finger zooms, and the first then does nothing more.
    if (event.button !== 0 || !event.isPrimary) return
    if (event.pointerType === 'mouse') {
      isMouseDown.current = true
      press(event)
      mouseDrag.current = event.shiftKey ? undefined : dragFrom(event)
      return
    }
    // A finger or a pen that comes down may be about to scroll, so it does
    // nothing until the browser calls it a click.
    const down: Contact = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      isSelecting: false,
    }
    contact.current = down
    // One that rests on a note selects on to it from what is selected.
    window.clearTimeout(longPress.current)
    longPress.current = window.setTimeout(() => {
      const hit = hitAt({ clientX: down.x, clientY: down.y })
      const ref = hit && refAt(hit, undefined)
      const isResting = contact.current === down && !down.isSelecting
      if (!ref || !isResting || getEditor().mode.name === 'notes') return
      down.isSelecting = true
      update((current) => selectTowards(current, ref))
    }, LONG_PRESS_MS)
  }

  // What a drag of the mouse starts from, when it went down on a note in
  // Normal.
  function dragFrom(event: React.MouseEvent): MouseDrag | undefined {
    const editor = getEditor()
    const head = editor.selection?.head
    if (editor.mode.name !== 'normal' || !head) return undefined
    if (linesOf(editor, head).length === 0) return undefined
    const [low, high] = [0, 1].map((line) =>
      view.current?.staffLineY(head, line),
    )
    const stepHeight = Math.abs((low ?? 0) - (high ?? 0))
    if (stepHeight === 0) return undefined
    return {
      x: event.clientX,
      y: event.clientY,
      editor,
      stepHeight,
      kind: undefined,
      steps: 0,
    }
  }

  // Moves the note a mouse went down on by as many steps as the mouse has
  // gone up or down, or says that the drag is sideways and selects a run.
  function isMovingNote(event: React.PointerEvent, drag: MouseDrag): boolean {
    const across = Math.abs(event.clientX - drag.x)
    const along = Math.abs(event.clientY - drag.y)
    if (!drag.kind && along >= PITCH_DRAG_START && along > across) {
      drag.kind = 'pitch'
    }
    if (!drag.kind && across >= DRAG_START) drag.kind = 'run'
    if (drag.kind !== 'pitch') return false
    const steps = Math.round((drag.y - event.clientY) / drag.stepHeight)
    if (steps !== drag.steps) {
      drag.steps = steps
      update(() => (steps === 0 ? drag.editor : pitchSteps(drag.editor, steps)))
    }
    return true
  }

  function onClick(event: React.MouseEvent) {
    // A mouse has already pressed, and a drag has selected.
    if (!contact.current || contact.current.isSelecting) return
    // The second of two taps is found here and not left to a double click,
    // since a phone's browser may keep double taps for zooming.
    const { clientX: x, clientY: y, timeStamp: time } = event
    const last = lastTap.current
    const isSecond =
      time - last.time < DOUBLE_TAP_MS &&
      Math.hypot(x - last.x, y - last.y) < DOUBLE_TAP_REACH
    lastTap.current = { x, y, time }
    if (isSecond && getEditor().mode.name !== 'notes') pressTwice(event)
    else press(event)
  }

  function onDoubleClick(event: React.MouseEvent) {
    // A double tap was already found by its clicks.
    if (!contact.current) pressTwice(event)
  }

  // A finger drawn sideways selects from the note it came down on to the
  // one it is over. Up and down, it scrolls the page.
  function onContactMove(event: React.PointerEvent, from: Contact) {
    if (getEditor().mode.name === 'notes') return
    const across = Math.abs(event.clientX - from.x)
    const along = Math.abs(event.clientY - from.y)
    // A finger that has moved is not resting.
    if (Math.max(across, along) >= DRAG_START) {
      window.clearTimeout(longPress.current)
    }
    if (!from.isSelecting) {
      if (across < DRAG_START || across < along) return
      const start = hitAt({ clientX: from.x, clientY: from.y })
      const ref = start && refAt(start, undefined)
      if (!ref) return
      from.isSelecting = true
      update((current) => select(current, ref))
    }
    extendTo(hitAt(event))
  }

  function extendTo(hit: Hit | undefined) {
    const { selection, mode } = getEditor()
    const anchor = selection?.anchor
    // Whole measures are selected whatever voices they have.
    const voice = mode.name === 'measures' ? undefined : anchor?.voice
    const to = hit && anchor && refAt(hit, voice)
    if (to) update((current) => select(current, to, true))
  }

  function onPointerMove(event: React.PointerEvent) {
    // A pen held over the screen moves as a mouse does.
    if (event.pointerType !== 'mouse' && event.buttons !== 0) {
      if (contact.current?.pointerId === event.pointerId) {
        onContactMove(event, contact.current)
      }
      return
    }
    const editor = getEditor()
    const mark = ghost.current
    if (!mark) return
    const hit = hitAt(event)
    // In Notes mode, a ghost note shows where a click would put one.
    const ref =
      editor.mode.name === 'notes' && hit
        ? refAt(hit, editor.cursor.voice)
        : undefined
    const box = ref && view.current?.eventBox(ref)
    const y = hit && view.current?.staffLineY(hit, hit.staffLine)
    mark.hidden = !box || y === undefined
    if (box && y !== undefined) {
      mark.style.left = `${box.left + box.width / 2}px`
      mark.style.top = `${y}px`
    }
    // Dragging with the button down selects a run of notes in the voice
    // the drag started in.
    const isDragging = isMouseDown.current && event.buttons === 1
    if (editor.mode.name === 'notes' || !isDragging) return
    const drag = mouseDrag.current
    if (drag && isMovingNote(event, drag)) return
    // A press that has not yet gone anywhere leaves what it selected.
    if (!drag || drag.kind === 'run') extendTo(hit)
  }

  const head = selection?.head
  const verse = mode.name === 'lyrics' ? mode.verse : 1

  return (
    <div className="sheet" ref={sheet}>
      <div className="page">
        <header className="heading">
          <h2>{title}</h2>
          {composer && <p>{composer}</p>}
        </header>
        <div
          className={mode.name === 'notes' ? 'music entry' : 'music'}
          onPointerDown={onPointerDown}
          onClick={onClick}
          onDoubleClick={onDoubleClick}
          onPointerMove={onPointerMove}
          onPointerUp={() => {
            mouseDrag.current = undefined
            window.clearTimeout(longPress.current)
          }}
          onPointerCancel={() => {
            contact.current = undefined
            window.clearTimeout(longPress.current)
          }}
          // A finger resting on a note selects, and opens no menu of the
          // browser's.
          onContextMenu={(event) => {
            if (contact.current) event.preventDefault()
          }}
          onPointerLeave={() => {
            if (ghost.current) ghost.current.hidden = true
          }}
        >
          <div className="systems" ref={systems} />
          <div className="overlay" ref={overlay} />
          <div className="ghost" ref={ghost} hidden />
          <div className="playhead" ref={playheadMark} hidden />
          {(mode.name === 'lyrics' || mode.name === 'chords') &&
            head &&
            textBox && (
              <TextEntry
                key={[
                  mode.name,
                  verse,
                  ...EVENT_PLACE.map((field) => head[field]),
                ].join()}
                kind={mode.name}
                at={head}
                box={textBox}
                verse={verse}
                onVerse={(next) => update((editor) => setVerse(editor, next))}
                onDone={() => update(toNormal)}
              />
            )}
        </div>
        <PrintedScore score={score} look={look} />
      </div>
    </div>
  )
}
