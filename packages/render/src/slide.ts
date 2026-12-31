// Shows the eye where the notes of a line went when it is laid out anew: each
// thing drawn on it starts where it was and slides to its place.

import type { SystemGeometry } from './geometry.ts'

// Short enough that nobody waits for it, and long enough to be followed.
const SLIDE_MS = 150

// In drawing units, what is longer than this across or down, as a staff line,
// a beam, or a brace is, is stretched from what it was. Anything shorter only
// moves, so that a note keeps its shape.
const LONGEST_MOVED = 40

// Less than this, in drawing units, is not seen to move.
const LEAST_SEEN = 0.5

// A place on the line now, and where the same place was.
type Stop = { now: number; was: number }

type Stops = { across: Stop[]; down: Stop[] }

function inOrder(stops: Stop[]): Stop[] {
  return stops.toSorted((a, b) => a.now - b.now)
}

// The places that a line has now and had before: the ends of its measures and
// the notes in them across it, and its staves down it.
function stopsOf(before: SystemGeometry, now: SystemGeometry): Stops {
  const across: Stop[] = []
  const down: Stop[] = []
  for (const measure of now.measures) {
    const was = before.measures.find((one) => one.measure === measure.measure)
    if (!was) continue
    across.push({ now: measure.left, was: was.left })
    across.push({ now: measure.right, was: was.right })
    measure.staves.forEach((staff, index) => {
      const old = was.staves[index]
      if (!old) return
      down.push({ now: staff.top, was: old.top })
      down.push({ now: staff.bottom, was: old.bottom })
      staff.voices.forEach((events, voice) => {
        const oldEvents = old.voices[voice] ?? []
        // Rests may have become a note, or a note been split.
        if (oldEvents.length !== events.length) return
        events.forEach(({ x }, event) => {
          const oldEvent = oldEvents[event]
          if (oldEvent) across.push({ now: x, was: oldEvent.x })
        })
      })
    })
  }
  return { across: inOrder(across), down: inOrder(down) }
}

// Where a place on the line was, from the nearest on either side of it.
function wasAt(place: number, stops: Stop[]): number {
  const next = stops.find(({ now }) => now >= place) ?? stops.at(-1)
  const previous = stops.findLast(({ now }) => now <= place) ?? stops[0]
  if (!next || !previous) return place
  const length = next.now - previous.now
  if (length <= 0) return place + previous.was - previous.now
  const share = (place - previous.now) / length
  return previous.was + share * (next.was - previous.was)
}

// How far something was from its place now, and how much longer it was, along
// the line or down it.
function shift(start: number, length: number, stops: Stop[]) {
  if (length <= LONGEST_MOVED) {
    const middle = start + length / 2
    return { by: wasAt(middle, stops) - middle, scale: 1 }
  }
  const was = wasAt(start, stops)
  const scale = (wasAt(start + length, stops) - was) / length
  return { by: was - scale * start, scale }
}

// Whether the system asks for less motion.
export function hasLessMotion(): boolean {
  return matchMedia('(prefers-reduced-motion: reduce)').matches
}

// Slides what is drawn on a line from where it was `before` to where it is.
export function slideLine(
  element: HTMLElement,
  before: SystemGeometry,
  now: SystemGeometry,
): void {
  const { across, down } = stopsOf(before, now)
  // What is drawn turned, as the letters along a glissando are, has other
  // directions, and is at its new place at once.
  const shapes = element.querySelectorAll<SVGGraphicsElement>(
    ':is(path, rect, text):not([transform] *)',
  )
  // The boxes are all read before anything is set to move.
  const slides = Array.from(shapes, (shape) => {
    const box = shape.getBBox()
    const x = shift(box.x, box.width, across)
    const y = shift(box.y, box.height, down)
    return { shape, x, y }
  })
  for (const { shape, x, y } of slides) {
    const isSeen = Math.abs(x.by) > LEAST_SEEN || Math.abs(y.by) > LEAST_SEEN
    if (!isSeen) continue
    const from = `translate(${x.by}px, ${y.by}px) scale(${x.scale}, ${y.scale})`
    shape.animate([{ transform: from }, { transform: 'none' }], {
      duration: SLIDE_MS,
      easing: 'ease-out',
    })
  }
}

// Slides a whole line down the page, from `by` pixels off its place.
export function slideDown(element: HTMLElement, by: number): void {
  if (Math.abs(by) <= LEAST_SEEN) return
  element.animate([{ translate: `0 ${by}px` }, { translate: '0 0' }], {
    duration: SLIDE_MS,
    easing: 'ease-out',
  })
}
