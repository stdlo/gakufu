// What a mouse, a finger, and a pen do on the music: a press selects, or with
// a mouse writes, a drag selects a run or moves the note it started on, and a
// finger that rests selects on to a note.

import { cursorAt } from '@gakufu/core'
import { expectSound } from '@gakufu/playback'
import type { Hit } from '@gakufu/render'
import { useEffect, useRef } from 'react'
import { flushSync } from 'react-dom'
import { choosePlace } from './carrying.ts'
import {
  hasCircle,
  kindOfPage,
  kindSelected,
  type Chosen,
  type Held,
} from './circle/circles.ts'
import {
  canHold,
  HOLD_MS,
  STILL,
  takeAtPointer,
  takeHold,
  tapped,
} from './circle/holding.ts'
import { MEASURE, take } from './circle/middle.ts'
import { usualPlace } from './circle/usualPlace.ts'
import {
  goToWrite,
  headAt,
  pick,
  pickToWriteOver,
  pressOn,
  tapOn,
} from './chordNotes.ts'
import { holdsSelecting, NORMAL, sameEvent, type Editor } from './editor.ts'
import { placeNote } from './entry.ts'
import { isMarking, isReading, touch } from './modes.ts'
import {
  dragTo,
  FINGER_START,
  followFinger,
  isDragOver,
  isOnMovable,
  namePassing,
  putBack,
  takeSelected,
  type NoteDrag,
} from './noteDrag.ts'
import { linesOf } from './overlay.ts'
import {
  restOn,
  select,
  selectMeasure,
  selectMeasureTowards,
  selectTowards,
} from './selection.ts'
import { asksForOwnMenu } from './ownMenu.ts'
import { DOUBLE_TAP_MS } from './pointer.ts'
import { useSettings } from './settings.ts'
import { isFingerTaken, keepPageStill, takeFinger } from './stillPage.ts'
import { getEditor, update, useEditor } from './store.ts'
import { tabOf } from './tabs.ts'
import {
  lookUnder,
  modeOf,
  refAt,
  selectWritten,
  type Drawn,
  type Point,
  type Tap,
} from './underPointer.ts'
import { useHand } from './useHand.ts'
import { openText } from './verseText.ts'

// A finger or a pen on the score, from when it comes down. `note` is there
// where it came down on what is selected, for a drag up or down to move, and
// `isMoving` once one does.
type Contact = {
  pointerId: number
  target: EventTarget
  x: number
  y: number
  time: number
  hasMoved: boolean
  isSelecting: boolean
  note?: NoteDrag
  isMoving: boolean
  // Where the finger rests, and what waits for it to have rested there.
  restsAt: { x: number; y: number }
  resting?: ReturnType<typeof setTimeout>
}

// A mouse that is down on the music: where it went down, and what its drag
// does, which is undecided while it is on a note's head and has gone nowhere
// yet. A drag up or down from a head moves the note, by a step for each
// `stepHeight` CSS pixels.
type MouseDrag = {
  x: number
  y: number
  kind: 'undecided' | 'pitch' | 'run'
  stepHeight: number
  note: NoteDrag
}

// How far, in CSS pixels, a finger or a mouse goes sideways before it is
// selecting notes and not pressing one.
const DRAG_START = 10
// How far a mouse goes up or down, besides a whole step of the staff, before
// it is moving the note it is on, so that a click that wobbles moves none.
const PITCH_DRAG_START = 8
// Whether a tap on a note opens its circle while the score is only read. Without,
// it picks the note, to play from or to change, and nothing that is read can be
// changed by a tap alone.
const TAP_OPENS_CIRCLE_WHILE_READING: boolean = false
// How long, in milliseconds, a finger rests on a note to select on to it, as
// a click with Shift does.
const REST_MS = 500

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

// The handlers for the element that holds the music, the element that marks
// the note a click would write, and the one that names the note a finger moves.
export function useScorePointer(
  drawn: Drawn,
  // Given while a finger opens the circle of choices for what it is on: round
  // itself where it rests, and at the circle's usual place where it taps. A tap
  // on anything else closes the circle, with nothing held. While the score is
  // changed, a finger then moves the note that is selected, too.
  onHold: ((held: Held | undefined) => void) | undefined,
  // Given what a right click is on.
  onRightClick: (held: Held) => void,
) {
  const { view } = drawn
  const under = lookUnder(drawn)
  const { hitAt, headUnder, stepOnScreenAt, isOnHead, isOnMusic, writtenAt } =
    under
  const ghost = useRef<HTMLDivElement>(null)
  const passing = useRef<HTMLDivElement>(null)
  const holding = useRef<HTMLDivElement>(null)
  const mode = useEditor((editor) => editor.mode.name)
  // Undefined while a mouse is used, and once two fingers are down.
  const contact = useRef<Contact>(undefined)
  const mouseDrag = useRef<MouseDrag>(undefined)
  // The last tap: what it was on, and when.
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
      const isMoving =
        mouseDrag.current?.kind === 'pitch' || contact.current?.isMoving
      if (event.key !== 'Escape' || !isMoving) return
      event.preventDefault()
      event.stopImmediatePropagation()
      putNoteBack()
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [])

  // So does a second finger, wherever it comes down, and it presses nothing. The
  // first then does nothing more, whatever it was at. The hand that holds a
  // pencil does nothing at all: nothing else hears of it, and it neither
  // scrolls nor presses.
  //
  // A browser holds a scroll back until a listener that may refuse a touch has
  // heard of it. Only a hand is refused, and there is one only where a pencil
  // was ever used, so on every other device nothing here can refuse.
  const hand = useHand()
  const hasPencil = useSettings().pencil === 'used'
  useEffect(() => {
    let isOfHand = false
    function onSecondFinger(event: PointerEvent) {
      isOfHand = hand.isHand(event)
      if (isOfHand) event.stopImmediatePropagation()
      const isMoving = contact.current?.isMoving === true
      // The first touch of a pencil is one beside a finger that moves a note.
      if (isOfHand || (event.isPrimary && !isMoving)) return
      if (isMoving) {
        event.stopPropagation()
        putNoteBack()
      }
      contact.current = undefined
      showHolding(undefined)
    }
    function onTouchStart(event: TouchEvent) {
      if (!isOfHand) return
      event.preventDefault()
      event.stopPropagation()
    }
    const watching = new AbortController()
    const first = { capture: true, signal: watching.signal }
    window.addEventListener('pointerdown', onSecondFinger, first)
    if (hasPencil) {
      window.addEventListener('touchstart', onTouchStart, {
        ...first,
        passive: false,
      })
    }
    return () => watching.abort()
  }, [hand, hasPencil])

  function putNoteBack() {
    const note = contact.current?.note ?? mouseDrag.current?.note
    if (note) putBack(note)
    mouseDrag.current = undefined
    letNoteGo()
  }

  // The finger that moved a note does nothing more.
  function letNoteGo() {
    contact.current = undefined
    if (passing.current) passing.current.hidden = true
  }

  // Selects the note at a click or a tap. In Notes mode a click writes one
  // where there is no head under it, which the ghost note has shown. A tap,
  // which nothing shows the place of, only says where the piano's keys write.
  function press(event: Tap) {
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
      const head = headUnder(event, hit, contact.current !== undefined)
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
  function pressTwice(event: Point) {
    const hit = hitAt(event)
    const ref = hit && refAt(hit, undefined)
    if (!ref || getEditor().mode.name === 'notes') return
    update((current) =>
      holdsSelecting(current)
        ? selectMeasureTowards(current, ref)
        : selectMeasure(select(current, ref)),
    )
  }

  // Takes the whole measure at a second tap, as the middle of a circle does, or
  // while selecting is held on, goes on to all of it. With a tab of the keyboard
  // on, a second note soon after the first is written at as any other, and the
  // marks go on all the notes of the measure.
  function takeMeasure(event: Tap) {
    const editor = getEditor()
    const tab = tabOf(editor.mode)
    if (tab && tab !== 'marks') {
      press(event)
      return
    }
    pressTwice(event)
    if (!tab && !holdsSelecting(editor)) update((now) => take(now, MEASURE))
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
        ? stepOnScreenAt(head)
        : 0
    return {
      x: event.clientX,
      y: event.clientY,
      kind: stepHeight > 0 ? 'undecided' : 'run',
      stepHeight,
      note: takeSelected(),
    }
  }

  // Moves the note a mouse went down on by as many steps as the mouse has
  // gone up or down, or selects a run once the mouse has gone sideways.
  function onDrag(event: React.PointerEvent, drag: MouseDrag) {
    if (drag.kind !== 'run' && isDragOver(drag.note)) {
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
    if (drag.kind === 'undecided' || steps === drag.note.steps) return
    dragTo(drag.note, steps)
  }

  // Moves the note a finger holds as far as the finger has gone, and says its
  // name.
  function moveNote(event: React.PointerEvent, from: Contact, note: NoteDrag) {
    if (isDragOver(note)) return letNoteGo()
    const head = getEditor().selection?.head
    const stepHeight = head ? stepOnScreenAt(head) : 0
    followFinger(note, from.y - event.clientY, stepHeight)
    if (passing.current) namePassing(passing.current, event)
  }

  // Opens the circle for what a finger has rested on, which then belongs to
  // the circle.
  function hold(from: Contact) {
    showHolding(undefined)
    if (!onHold || contact.current !== from) return
    const held = takeHold(under, { clientX: from.x, clientY: from.y })
    if (!held) return
    contact.current = undefined
    keepPageStill(from.target)
    takeFinger()
    const { x, y, pointerId } = from
    onHold({ ...held, at: { x, y }, place: 'finger', by: { pointerId } })
  }

  // Shows a finger that a circle is about to open round it: a ring that closes
  // in on it for as long as it has to rest, from the moment it does. Shown
  // anew, it starts over.
  function showHolding(at: { x: number; y: number } | undefined) {
    const ring = holding.current
    if (!ring) return
    ring.hidden = true
    if (!at) return
    ring.style.left = `${at.x}px`
    ring.style.top = `${at.y}px`
    // Read, so that the browser starts the ring's motion from its beginning.
    void ring.offsetWidth
    ring.hidden = false
  }

  // Waits for a finger to have rested where it is now, on something that has a
  // circle.
  function awaitHold(from: Contact, point: Point) {
    const { clientX: x, clientY: y } = point
    clearTimeout(from.resting)
    from.restsAt = { x, y }
    if (!canHold(under, point)) return
    showHolding({ x, y })
    from.resting = setTimeout(() => hold(from), HOLD_MS)
  }

  // A finger that goes on, or is lifted, is not holding.
  function endHold(from: Contact) {
    clearTimeout(from.resting)
    showHolding(undefined)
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
    // where it rested. On what is selected it scrolls nothing.
    const { target } = event
    const note =
      onHold && isOnMovable(under, event) ? takeSelected() : undefined
    if (note) keepPageStill(target)
    const from: Contact = {
      pointerId: event.pointerId,
      target,
      x: event.clientX,
      y: event.clientY,
      time: event.timeStamp,
      hasMoved: false,
      isSelecting: false,
      ...(note && { note }),
      isMoving: false,
      restsAt: { x: event.clientX, y: event.clientY },
    }
    contact.current = from
    if (onHold) awaitHold(from, event)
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
    endHold(from)
    if (from.isMoving) {
      // The browser lets only the end of a touch turn the sound on, for the
      // next note that is moved where this one was not heard.
      expectSound()
      return letNoteGo()
    }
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
  function tappedOn(event: Point): string | undefined {
    const hit = hitAt(event)
    const ref = hit && refAt(hit, undefined)
    if (!hit || !ref) return undefined
    const head = headAt(linesOf(getEditor(), ref), hit.staffLine)
    return JSON.stringify([ref, head])
  }

  // Whether a tap is the second of two on one thing. That is found here and not
  // left to a double click, since a phone's browser may keep double taps for
  // zooming.
  function isSecondTap(event: Tap): boolean {
    const on = tappedOn(event)
    const last = lastTap.current
    lastTap.current = { on, time: event.timeStamp }
    const isSoon = event.timeStamp - last.time < DOUBLE_TAP_MS
    return isSoon && on !== undefined && on === last.on
  }

  // Goes on to change something else with a finger, with what is typed kept
  // first.
  function goOnTo(change: (editor: Editor) => Editor): void {
    const typing = document.activeElement
    if (typing instanceof HTMLInputElement) typing.blur()
    update(change)
  }

  // While something is changed, a tap on what is written at a note changes
  // that, and where whole measures are changed, one on a note's head the note. It
  // stays with what is being changed while notes are written or given marks, while
  // selecting is held on, and while the verses are typed as text, where a tap
  // finds a note's place in it. Says whether it went on.
  function goesOn(event: Point): boolean {
    const editor = getEditor()
    const { name } = editor.mode
    const stays =
      name === 'view' ||
      name === 'notes' ||
      isMarking(editor) ||
      holdsSelecting(editor) ||
      openText(editor) !== undefined
    if (stays) return false
    const written = writtenAt(event)
    if (written) {
      goOnTo((current) =>
        selectWritten({ ...current, mode: modeOf(written) }, written),
      )
      return true
    }
    const hit = hitAt(event)
    const head = hit && headUnder(event, hit, contact.current !== undefined)
    if (!head || name !== 'measures') return false
    goOnTo((current) => pick({ ...current, mode: NORMAL }, head.ref, head.note))
    return true
  }

  // A tap while viewing touches what it is on, and changes nothing.
  function tapWhileViewing(event: React.MouseEvent) {
    const written = writtenAt(event)
    if (written) {
      event.stopPropagation()
      update((editor) => touch(selectWritten(editor, written), modeOf(written)))
      return
    }
    if (!isOnMusic(event)) return
    // What the page round the music does at a tap is not done as well.
    event.stopPropagation()
    pickWhileViewing(event)
  }

  function pickWhileViewing(event: Tap) {
    const isTwice = isSecondTap(event)
    if (isTwice) takeMeasure(event)
    else {
      press(event)
      update((editor) => touch(editor, NORMAL))
    }
    const picked = kindSelected(getEditor())
    if (TAP_OPENS_CIRCLE_WHILE_READING && picked && hasCircle(picked.kind)) {
      openForTap(event, picked, pickWhileViewing)
    }
  }

  // Opens the circle at its usual place for what was tapped, which is marked on
  // the page by then, for the circle to stand clear of.
  function openForTap(
    event: Point,
    picked: Chosen,
    onTapAgain: (tap: Tap) => void,
  ) {
    onHold?.({
      ...picked,
      at: { x: event.clientX, y: event.clientY },
      place: 'usual',
      stands: usualPlace(),
      onTapAgain,
    })
  }

  // A tap while the score is changed selects. The circle goes to the note or
  // rest it is on, or to the measure at a second tap, and closes at a tap on
  // anything else. The circle may lie over what was tapped, and then hears the
  // second tap.
  function tapWhileChanging(event: Tap) {
    const isTwice = isSecondTap(event)
    if (!goesOn(event)) {
      if (isTwice) takeMeasure(event)
      else press(event)
    }
    const held = isMarking(getEditor())
      ? undefined
      : tapped(under, event, isTwice)
    if (!onHold || !held) {
      onHold?.(undefined)
      return
    }
    // The circle has what can be done here, and nothing need say it.
    flushSync(() => update((editor) => ({ ...editor, notice: undefined })))
    openForTap(event, held, tapWhileChanging)
  }

  // A tap while something copied waits to be pasted is the place for it, and
  // opens nothing. Says whether it was one.
  function choosesPlace(event: React.MouseEvent): boolean {
    const { carried, mode } = getEditor()
    const hit = hitAt(event)
    const at = hit && refAt(hit, undefined)
    if (!carried || !at || (mode.name === 'view' && !isOnMusic(event))) {
      return false
    }
    event.stopPropagation()
    if (mode.name === 'notes') press(event)
    goOnTo((editor) => choosePlace(editor, at))
    onHold?.(undefined)
    return true
  }

  function onClick(event: React.MouseEvent) {
    // A mouse has already pressed, and a drag has selected or moved a note.
    if (!contact.current || contact.current.isSelecting) return
    if (choosesPlace(event)) return
    // The next drag may sound a note, and only a tap may turn the sound on.
    if (onHold) expectSound()
    if (getEditor().mode.name === 'view') {
      onHold?.(undefined)
      tapWhileViewing(event)
      return
    }
    tapWhileChanging(event)
  }

  function onDoubleClick(event: React.MouseEvent) {
    // A double tap was already found by its clicks.
    if (!contact.current) pressTwice(event)
  }

  // A finger drawn sideways selects from the note it came down on to the
  // one it is over, or while selecting is held on, from what is selected. Up
  // and down, it moves what is selected where it came down on that, and scrolls
  // the page from anywhere else.
  function onContactMove(event: React.PointerEvent, from: Contact) {
    const across = Math.abs(event.clientX - from.x)
    const along = Math.abs(event.clientY - from.y)
    if (Math.max(across, along) >= DRAG_START) {
      from.hasMoved = true
      endHold(from)
    } else if (onHold && !from.hasMoved) {
      const { x, y } = from.restsAt
      const gone = Math.hypot(event.clientX - x, event.clientY - y)
      if (gone > STILL) awaitHold(from, event)
    }
    const isUpOrDown = along >= FINGER_START && along > across
    if (from.note && !from.isMoving && !from.isSelecting && isUpOrDown) {
      from.isMoving = true
      takeFinger()
      // The note it came down on is drawn anew, and what follows is heard here,
      // off the music too.
      event.currentTarget.setPointerCapture(event.pointerId)
    }
    if (from.note && from.isMoving) return moveNote(event, from, from.note)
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
    const isWriting =
      hit !== undefined && !headUnder(event, hit, contact.current !== undefined)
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

  // What is being typed is kept first. A score that is read has nothing on it
  // selected, so there the click is for the page.
  function askAtPointer(event: React.MouseEvent) {
    if (!asksForOwnMenu(event)) return
    event.preventDefault()
    const { name } = getEditor().mode
    if (name === 'lyrics' || name === 'chords') {
      goOnTo((current) => ({ ...current, mode: NORMAL }))
    }
    const held = isReading(getEditor())
      ? kindOfPage()
      : takeAtPointer(under, event)
    const at = { x: event.clientX, y: event.clientY }
    onRightClick({ ...held, at, place: 'pointer' })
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
    onPointerCancel: ({ pointerId }: React.PointerEvent) => {
      if (contact.current?.pointerId !== pointerId) return
      endHold(contact.current)
      if (contact.current.isMoving) return putNoteBack()
      offerRun()
      contact.current = undefined
    },
    // A finger resting on a note selects, and opens no menu of the
    // browser's.
    onContextMenu: (event: React.MouseEvent) => {
      if (contact.current || isFingerTaken()) event.preventDefault()
    },
    onPointerLeave: () => {
      if (ghost.current) ghost.current.hidden = true
    },
  }
  return { ghost, passing, holding, handlers, askAtPointer }
}
