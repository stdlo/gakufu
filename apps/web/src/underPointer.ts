// What of the drawn music a mouse, a finger, or a pen is on.

import type { EventRef } from '@gakufu/core'
import type { Hit, ScoreView, Written } from '@gakufu/render'
import { scaleOf } from '@gakufu/render/scale'
import type { RefObject } from 'react'
import { headAt, pick } from './chordNotes.ts'
import { isPrinted, type Editor, type EditingMode } from './editor.ts'
import { linesOf } from './overlay.ts'
import { select } from './selection.ts'
import { getEditor } from './store.ts'

// The drawn music, and what it is drawn in.
export type Drawn = {
  view: RefObject<ScoreView | undefined>
  systems: RefObject<HTMLElement | null>
}

// A place on the screen, as a mouse or pointer event gives it.
export type Point = { clientX: number; clientY: number }

// A tap or a click there, as its event gives it.
export type Tap = Point & { shiftKey: boolean; timeStamp: number }

// How far beside a note's drawing a press is still on its head.
const HEAD_REACH = 3
// How far from a note's head a finger is still on it while writing.
export const FINGER_REACH = 12
// How far from a note or a staff a finger is still on it while viewing, where
// a tap on the empty page puts the bars away.
const PAGE_REACH = 14
// How far from a measure's staff a finger that rests is still on the measure:
// to the middle between two staves.
export const MEASURE_REACH = 32

// The mode that changes what is written at a note besides its pitch.
export function modeOf({ kind, verse = 1 }: Written): EditingMode {
  if (kind === 'word') return { name: 'lyrics', verse }
  if (kind === 'chordSymbol') return { name: 'chords' }
  return { name: 'fingers', otherSide: false }
}

// Selects the note that something is written at, and of a chord with fingers the
// one whose finger it is.
export function selectWritten(editor: Editor, { ref, note }: Written): Editor {
  return note === undefined ? select(editor, ref) : pick(editor, ref, note)
}

// The event a pointer is on: in Notes mode the nearest one in the voice
// being written, and otherwise the nearest one in any voice that is
// printed.
export function refAt(
  hit: Hit,
  inVoice: number | undefined,
): EventRef | undefined {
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

// What finds what is under a pointer on the drawn music.
export type Under = ReturnType<typeof lookUnder>

export function lookUnder({ view, systems }: Drawn) {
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
    point: Point,
    hit: Hit,
    isFinger: boolean,
  ): { ref: EventRef; note: number } | undefined {
    const editor = getEditor()
    const at = pointIn(point)
    const { part, staff, measure } = hit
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

  // How far one step of the selected note's staff is, in the music's own
  // pixels.
  function stepHeightAt(ref: EventRef): number {
    const top = view.current?.staffLineY(ref, 0)
    const next = view.current?.staffLineY(ref, 1)
    return top === undefined || next === undefined ? 0 : next - top
  }

  // The same on the screen, where two fingers may have made the music larger.
  function stepOnScreenAt(ref: EventRef): number {
    return systems.current ? stepHeightAt(ref) * scaleOf(systems.current) : 0
  }

  // Whether a mouse is on the head of a note, and not only nearest to it.
  function isOnHead(point: Point): boolean {
    const at = pointIn(point)
    const hit = hitAt(point)
    const ref = hit && refAt(hit, undefined)
    const box = ref && view.current?.eventBox(ref, true)
    if (!at || !box) return false
    const isBeside =
      at.x < box.left - HEAD_REACH || at.x > box.left + box.width + HEAD_REACH
    const lines = linesOf(getEditor(), ref)
    return !isBeside && headAt(lines, hit.staffLine) !== undefined
  }

  // Whether a finger is on a note or a staff, and not on the page round them.
  function isOnMusic(point: Point, reach = PAGE_REACH): boolean {
    const at = pointIn(point)
    const hit = hitAt(point)
    const ref = hit && refAt(hit, undefined)
    if (!at || !ref) return false
    const boxes = [
      view.current?.eventBox(ref, true),
      view.current?.measureBox(ref, true),
    ]
    return boxes.some(
      (box) =>
        box !== undefined &&
        at.x >= box.left - reach &&
        at.x <= box.left + box.width + reach &&
        at.y >= box.top - reach &&
        at.y <= box.top + box.height + reach,
    )
  }

  // How far a pointer is from the box round a note, with its stem.
  function awayFrom(ref: EventRef, point: Point): number {
    const at = pointIn(point)
    const box = view.current?.eventBox(ref, true)
    if (!at || !box) return Infinity
    const across = Math.max(box.left - at.x, at.x - box.left - box.width, 0)
    const along = Math.max(box.top - at.y, at.y - box.top - box.height, 0)
    return Math.hypot(across, along)
  }

  // The word, chord symbol, or finger that a tap is on: the nearest within a
  // finger's reach, where no note is nearer.
  function writtenAt(point: Point): Written | undefined {
    const at = pointIn(point)
    const found = at && view.current?.written(at.x, at.y)
    if (!found || found.distance > FINGER_REACH) return undefined
    const hit = hitAt(point)
    const ref = hit && refAt(hit, undefined)
    return ref && awayFrom(ref, point) < found.distance ? undefined : found
  }

  return {
    hitAt,
    headUnder,
    stepOnScreenAt,
    isOnHead,
    isOnMusic,
    awayFrom,
    writtenAt,
  }
}
