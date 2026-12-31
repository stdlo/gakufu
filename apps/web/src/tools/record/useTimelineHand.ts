// What a mouse, a finger, or a pencil does on the time line. A drag shows what
// it will do as it goes and changes the take once, as it is let go. A mouse and
// a pencil drag what they come down on, and a finger only what a tap has chosen,
// as on the page of a score: a finger is for moving about.

import {
  moved,
  nearestStart,
  stretched,
  withBeatAt,
  withFirstAt,
  type BeatMap,
  type TakeNote,
} from '@gakufu/tools'
import { useEffect, useRef, type RefObject } from 'react'
import type { Scene } from './drawTimeline.ts'
import {
  beatNear,
  endAt,
  gripAt,
  noteAt,
  REACH,
  reachOf,
  type Place,
  type Within,
} from './underHand.ts'
import { RULER } from './viewport.ts'

export type HandProps = Within & {
  // Whether a tap adds to what is selected, and a finger draws a box.
  isPicking: boolean
  onSelect: (ids: ReadonlySet<number>) => void
  onNotes: (notes: TakeNote[]) => void
  onAdd: (time: number, midi: number) => void
  onBeats: (map: BeatMap) => void
  onBeatChosen: (beat: number) => void
  onLine: (time: number) => void
  // A note has come to another pitch under the hand.
  onPitch: (midi: number) => void
}

// What is drawn in place of the take while a hand holds something.
export type Held = {
  notes?: TakeNote[]
  selected?: ReadonlySet<number>
  map?: BeatMap
  box?: Scene['box']
  line?: number
}

type Hold = {
  from: Place
  hasMoved: boolean
  // What a tap there chooses, and whether beside what is selected.
  note?: TakeNote | undefined
  beat?: number | undefined
  isAdding: boolean
} & (
  | { kind: 'line' | 'pan' | 'first' | 'box' }
  | { kind: 'beat'; beat: number }
  | {
      kind: 'note'
      note: TakeNote
      ids: ReadonlySet<number>
      // A drag goes one way: a note is moved in pitch or in time, so that
      // putting one right never spoils the other.
      way: 'pitch' | 'time' | 'start' | 'end' | undefined
    }
)

// How far a press may slip and still be a tap, for a mouse and for a finger.
const SLIP = { fine: 3, coarse: 8 }
const DOUBLE_TAP_MILLISECONDS = 350
const DOUBLE_TAP_REACH = 24
// A beat that is dragged stays on a note's start this near to it.
const SNAP = 9

// Listens to the hand on the time line, and puts in `held` what it does.
export function useTimelineHand(
  canvas: RefObject<HTMLCanvasElement | null>,
  held: RefObject<Held>,
  props: HandProps,
  redraw: () => void,
): void {
  const latest = useRef(props)
  useEffect(() => {
    latest.current = props
  })

  useEffect(() => {
    const element = canvas.current
    if (!element) return
    const touches = new Map<number, Place>()
    let hold: Hold | undefined
    let lastTap: (Place & { time: number }) | undefined
    let sounded = 0

    const placeOf = (event: MouseEvent): Place => {
      const { left, top } = element.getBoundingClientRect()
      return { x: event.clientX - left, y: event.clientY - top }
    }

    const drop = () => {
      hold = undefined
      held.current = {}
      redraw()
    }

    const takeHold = (event: PointerEvent, from: Place): Hold => {
      const now = latest.current
      const touch = reachOf(event)
      const isFinger = touch === 'coarse'
      const isAdding = now.isPicking || event.shiftKey || event.metaKey
      const begun = { from, hasMoved: false, isAdding }
      const near = beatNear(now, from, REACH[touch])
      const beat = near?.beat
      if (near && (!isFinger || beat === now.beats?.chosen)) {
        return { ...begun, ...near }
      }
      if (from.y < RULER) return { ...begun, kind: 'line', beat }
      if (now.beats?.isSet) return { ...begun, kind: 'pan', beat }
      const grip = isFinger ? gripAt(now, from) : undefined
      const note = grip ?? noteAt(now, from, REACH[touch])
      const isIn = note !== undefined && now.selected.has(note.id)
      if (!note || (isFinger && !isIn)) {
        const draws = !isFinger || now.isPicking
        return { ...begun, kind: draws ? 'box' : 'pan', note }
      }
      const ids = isIn ? now.selected : new Set([note.id])
      const way = endAt(now, note, from, touch)
      sounded = note.midi
      return { ...begun, kind: 'note', note, ids, way }
    }

    const dragNotes = (
      { note, ids, way }: Hold & { kind: 'note' },
      by: Place,
    ) => {
      const { view, notes, onPitch } = latest.current
      const seconds = by.x / view.perSecond
      if (way === 'start' || way === 'end') {
        held.current = {
          notes: stretched(notes, ids, way, seconds),
          selected: ids,
        }
        return
      }
      const semitones = way === 'pitch' ? -Math.round(by.y / view.row) : 0
      const change = { semitones, seconds: way === 'time' ? seconds : 0 }
      const changedNotes = moved(notes, ids, change)
      held.current = { notes: changedNotes, selected: ids }
      const midi = changedNotes.find(({ id }) => id === note.id)?.midi
      if (midi !== undefined && midi !== sounded) onPitch(midi)
      sounded = midi ?? sounded
    }

    const dragBeat = (beat: number, kind: 'beat' | 'first', x: number) => {
      const { view, notes, beats } = latest.current
      if (!beats) return
      const time = Math.max(0, view.time(x))
      const starts = notes.map(({ start }) => start)
      const at = nearestStart(starts, time, SNAP / view.perSecond) ?? time
      const map =
        kind === 'first'
          ? withFirstAt(beats.map, at)
          : withBeatAt(beats.map, beat, at)
      held.current = { map }
    }

    const dragLine = ({ x }: Place) => {
      const { view } = latest.current
      const line = Math.max(0, Math.min(view.seconds, view.time(x)))
      held.current = { line }
      redraw()
    }

    const drawBox = (from: Place, to: Place) => {
      const { view, notes, selected, isPicking } = latest.current
      const [x, right] = [from.x, to.x].toSorted((a, b) => a - b)
      const [y, bottom] = [from.y, to.y].toSorted((a, b) => a - b)
      if (x === undefined || right === undefined) return
      if (y === undefined || bottom === undefined) return
      const inside = notes.filter(
        ({ start, end, midi }) =>
          view.x(end) >= x &&
          view.x(start) <= right &&
          view.y(midi) + view.row >= y &&
          view.y(midi) <= bottom,
      )
      held.current = {
        box: { x, y, width: right - x, height: bottom - y },
        selected: new Set([
          ...(isPicking ? selected : []),
          ...inside.map(({ id }) => id),
        ]),
      }
    }

    const onDown = (event: PointerEvent) => {
      if (event.button !== 0) return
      const place = placeOf(event)
      element.setPointerCapture(event.pointerId)
      if (event.pointerType === 'touch') {
        touches.set(event.pointerId, place)
        // A second finger turns whatever the first held into moving the view.
        if (touches.size > 1) {
          drop()
          return
        }
      }
      hold = takeHold(event, place)
      if (hold.kind === 'beat') latest.current.onBeatChosen(hold.beat)
      const choosesBeat = hold.beat !== undefined
      if (hold.kind === 'line' && !choosesBeat) dragLine(place)
    }

    const pinch = (id: number, place: Place) => {
      const before = [...touches.values()]
      touches.set(id, place)
      const [a, b] = before
      const [c, d] = [...touches.values()]
      if (!a || !b || !c || !d) return
      const { view } = latest.current
      const wide = (one: Place, other: Place) =>
        Math.max(24, Math.hypot(one.x - other.x, one.y - other.y))
      const middle = (c.x + d.x) / 2
      view.pan(middle - (a.x + b.x) / 2, (c.y + d.y - a.y - b.y) / 2)
      view.zoom(wide(c, d) / wide(a, b), middle)
    }

    const onMove = (event: PointerEvent) => {
      const place = placeOf(event)
      if (touches.size > 1) {
        if (touches.has(event.pointerId)) pinch(event.pointerId, place)
        return
      }
      if (!hold) return
      const by = { x: place.x - hold.from.x, y: place.y - hold.from.y }
      if (!hold.hasMoved) {
        const slip = SLIP[reachOf(event)]
        if (Math.hypot(by.x, by.y) <= slip) return
        hold.hasMoved = true
        if (hold.kind === 'note') {
          hold.way ??= Math.abs(by.y) > Math.abs(by.x) ? 'pitch' : 'time'
        }
      }
      const { view } = latest.current
      if (hold.kind === 'line') {
        dragLine(place)
      } else if (hold.kind === 'pan') {
        view.pan(by.x, by.y)
        hold.from = place
      } else if (hold.kind === 'box') {
        drawBox(hold.from, place)
      } else if (hold.kind === 'note') {
        dragNotes(hold, by)
      } else {
        dragBeat(hold.kind === 'beat' ? hold.beat : 0, hold.kind, place.x)
      }
      redraw()
    }

    const tap = (tapped: Hold, event: PointerEvent) => {
      const { view, selected, isPicking, beats, onSelect, onAdd } =
        latest.current
      const { from, note, isAdding, beat } = tapped
      if (note) {
        const ids = new Set(isAdding ? selected : [])
        if (isAdding && selected.has(note.id)) {
          ids.delete(note.id)
        } else {
          ids.add(note.id)
          latest.current.onPitch(note.midi)
        }
        onSelect(ids)
        return
      }
      const isOnView = tapped.kind === 'pan' || tapped.kind === 'line'
      if (isOnView && beat !== undefined) latest.current.onBeatChosen(beat)
      if (beats?.isSet || (tapped.kind !== 'pan' && tapped.kind !== 'box'))
        return
      const isSecond =
        lastTap &&
        event.timeStamp - lastTap.time < DOUBLE_TAP_MILLISECONDS &&
        Math.hypot(from.x - lastTap.x, from.y - lastTap.y) < DOUBLE_TAP_REACH
      lastTap = isSecond ? undefined : { ...from, time: event.timeStamp }
      if (isSecond) onAdd(view.time(from.x), view.midi(from.y))
      else if (!isPicking) onSelect(new Set())
    }

    const onUp = (event: PointerEvent) => {
      touches.delete(event.pointerId)
      const ended = hold
      const { notes, selected, map, line } = held.current
      if (!ended) return
      drop()
      const { onSelect, onNotes, onBeats, onLine } = latest.current
      if (line !== undefined) onLine(line)
      if (!ended.hasMoved) {
        tap(ended, event)
        return
      }
      if (selected) onSelect(selected)
      if (notes) onNotes(notes)
      if (map) onBeats(map)
    }

    const onCancel = (event: PointerEvent) => {
      touches.delete(event.pointerId)
      drop()
    }

    // The cursor says what a mouse would take hold of.
    const onHover = (event: PointerEvent) => {
      if (hold || event.pointerType === 'touch') return
      const now = latest.current
      const place = placeOf(event)
      const isOnBeat = beatNear(now, place, REACH.fine)
      const note = now.beats?.isSet ? undefined : noteAt(now, place, REACH.fine)
      const isOnEnd = note && endAt(now, note, place, 'fine')
      element.style.cursor =
        isOnBeat || isOnEnd ? 'ew-resize' : note ? 'grab' : 'default'
    }

    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      const { view } = latest.current
      if (event.ctrlKey || event.metaKey) {
        view.zoom(Math.exp(-event.deltaY / 200), placeOf(event).x)
        return
      }
      // A wheel that goes only up and down moves along the time, which is the
      // long way, and with Shift up and down the pitches.
      const isAcross = Math.abs(event.deltaX) > Math.abs(event.deltaY)
      if (event.shiftKey && !isAcross) view.pan(0, -event.deltaY)
      else view.pan(-(isAcross ? event.deltaX : event.deltaY), 0)
    }

    // A finger here is never the browser's: a fling it made of a drag would eat
    // the next tap of a button, and iOS would open its magnifier.
    const onTouch = (event: TouchEvent) => event.preventDefault()

    element.addEventListener('touchstart', onTouch, { passive: false })
    element.addEventListener('pointerdown', onDown)
    element.addEventListener('pointermove', onMove)
    element.addEventListener('pointermove', onHover)
    element.addEventListener('pointerup', onUp)
    element.addEventListener('pointercancel', onCancel)
    element.addEventListener('wheel', onWheel, { passive: false })
    return () => {
      element.removeEventListener('touchstart', onTouch)
      element.removeEventListener('pointerdown', onDown)
      element.removeEventListener('pointermove', onMove)
      element.removeEventListener('pointermove', onHover)
      element.removeEventListener('pointerup', onUp)
      element.removeEventListener('pointercancel', onCancel)
      element.removeEventListener('wheel', onWheel)
    }
  }, [canvas, held, redraw])
}
