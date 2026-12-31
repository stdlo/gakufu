// The finger on an open circle: which choice it lights, and what it does as it
// is lifted.

import { useEffect, useRef, useState, type RefObject } from 'react'
import { keepPageStill, takeFinger } from '../stillPage.ts'
import { getEditor } from '../store.ts'
import type { Choice, Held } from './circles.ts'
import {
  awayFrom,
  between,
  choiceAt,
  hasTurned,
  isOnCircle,
  meant,
  middleFor,
  slideOn,
  startSlide,
  type Point,
  type Slide,
  type Way,
} from './ring.ts'

// How long, in milliseconds, a finger rests on a choice that has choices of its
// own before they open round it, and on one that takes music away before that is
// lit, and how far, in CSS pixels, it goes in that time and is still resting.
const REST_MS = 300
const REST_REACH = 8
// How far a tap slips and is still one.
const TAP_SLIP = 14

// The choices that are open, those of what is held, or the ones that one of
// them has, which `from` then is. They come out of `origin`.
export type Ring = {
  choices: Choice[]
  middle: Point
  origin: Point
  from?: Choice
}

// Where a circle opened at a point stands on the screen, less what covers the
// screen's edges, which the padding of its layer is.
export function middleNear(layer: HTMLElement, at: Point): Point {
  const { paddingTop, paddingRight, paddingBottom, paddingLeft } =
    getComputedStyle(layer)
  return middleFor(at, {
    left: Number.parseFloat(paddingLeft),
    top: Number.parseFloat(paddingTop),
    right: innerWidth - Number.parseFloat(paddingRight),
    bottom: innerHeight - Number.parseFloat(paddingBottom),
  })
}

// A slide of the finger that opened a circle. While viewing it goes by where it
// is on the circle, since what goes one way at once may be a scroll that began
// with a rest.
function slideFrom(at: Point, middle: Point): Slide {
  const mayKnow = getEditor().mode.name !== 'view'
  return startSlide(at, middle, performance.now(), mayKnow)
}

// A finger that is down: where it came down, where it is, and where it last came
// to rest. `slide` is that of the finger that opened the circle, and one without
// came down on a circle that was open, and taps. `on` is the choice it is on,
// or the one a tap came down on, and `lit` the one that lifting it does.
type Finger = {
  pointerId: number
  from: Point
  at: Point
  rested: Point
  slide?: Slide
  on?: Choice | undefined
  lit?: Choice | undefined
}

export function useFinger(props: {
  layer: RefObject<HTMLElement | null>
  held: Held
  ring: Ring | undefined
  // A choice the finger was lifted from.
  onChoose: (choice: Choice) => void
  // One it goes on into the choices of, which open round a point.
  onEnter: (choice: Choice, middle: Point) => void
  // Lifted from the middle, where it gives up.
  onBack: () => void
  onClose: () => void
  // Where the finger is from the middle, as it comes down and at each move.
  onLean: (by: Point) => void
}): Way | undefined {
  const { layer, held, ring, onClose } = props
  const [lit, setLit] = useState<Way>()
  const finger = useRef<Finger>(undefined)
  const resting = useRef<ReturnType<typeof setTimeout>>(undefined)

  // The finger that opened the circle is on it from the first.
  useEffect(() => {
    const { at, by } = held
    if (!by || !layer.current) return
    const slide = slideFrom(at, middleNear(layer.current, at))
    finger.current = { ...by, from: at, at, rested: at, slide }
  }, [held, layer])

  function light(on: Finger, choice: Choice | undefined) {
    on.lit = choice
    setLit(choice?.way)
  }

  function meantIn(choices: Choice[], slide: Slide, at: Point) {
    const ways = choices.map(({ way }) => way)
    const way = meant(slide, at, ways)
    return choices.find((choice) => choice.way === way)
  }

  // The choice a tap comes down on: its button, or its word outside the plate.
  // It goes by the place, since a browser may give a touch to a button beside it.
  function tappedIn({ choices, middle }: Ring, at: Point) {
    const ways = choices.map(({ way }) => way)
    const button = document
      .elementFromPoint(at.x, at.y)
      ?.closest<HTMLElement>('[data-way]')
    const way = button ? button.dataset.way : choiceAt(at, middle, ways)
    return choices.find((choice) => choice.way === way)
  }

  function onDown(event: PointerEvent) {
    if (finger.current) {
      // A second finger gives up what the first one was doing.
      finger.current = undefined
      event.stopPropagation()
      onClose()
      return
    }
    if (!ring || event.button !== 0 || !event.target) return
    keepPageStill(event.target)
    takeFinger()
    const at = { x: event.clientX, y: event.clientY }
    const on = tappedIn(ring, at)
    finger.current = {
      pointerId: event.pointerId,
      from: at,
      at,
      rested: at,
      on,
    }
    props.onLean(between(ring.middle, at))
    light(finger.current, on)
  }

  function onMove(event: PointerEvent) {
    const on = finger.current
    if (!on || !ring || event.pointerId !== on.pointerId) return
    const at = { x: event.clientX, y: event.clientY }
    on.at = at
    props.onLean(between(ring.middle, at))
    if (on.slide) onSlide(on, slideOn(on.slide, at, performance.now()), ring)
    else light(on, awayFrom(on.from, at) <= TAP_SLIP ? on.on : undefined)
  }

  function onSlide(on: Finger, slide: Slide, { choices }: Ring) {
    on.slide = slide
    if (!layer.current) return
    const { at } = on
    const { far } = slide
    const into = hasTurned(slide, at) ? meantIn(choices, slide, far) : undefined
    if (into?.ring) {
      // It may have rested on the choice a moment before it turned.
      clearTimeout(resting.current)
      const middle = middleNear(layer.current, far)
      on.slide = { ...slide, start: far, middle, far: at }
      props.onEnter(into, middle)
      on.on = meantIn(into.ring, on.slide, at)
      light(on, on.on)
      return
    }
    const choice = meantIn(choices, slide, at)
    if (choice !== on.on) light(on, choice?.takesAway ? undefined : choice)
    else if (awayFrom(on.rested, at) <= REST_REACH) return
    on.on = choice
    on.rested = at
    clearTimeout(resting.current)
    if (choice?.ring) {
      resting.current = setTimeout(() => goInto(on, slide, choice), REST_MS)
    } else if (choice?.takesAway) {
      resting.current = setTimeout(() => light(on, choice), REST_MS)
    }
  }

  // Opens the choices of the choice a finger rests on, round the finger.
  function goInto(on: Finger, { began }: Slide, choice: Choice) {
    if (!layer.current) return
    const middle = middleNear(layer.current, on.at)
    on.slide = { ...slideFrom(on.at, middle), began }
    on.on = undefined
    light(on, undefined)
    props.onEnter(choice, middle)
  }
  useEffect(() => () => clearTimeout(resting.current), [])

  function onUp(event: PointerEvent) {
    const on = finger.current
    if (!on || !ring || event.pointerId !== on.pointerId) return
    clearTimeout(resting.current)
    finger.current = undefined
    setLit(undefined)
    if (on.lit) props.onChoose(on.lit)
    // Let go where it opened, the circle stays open for a tap, and so it does
    // where a finger was on what takes music away and had not come to rest.
    else if (on.slide && (on.slide.kind === 'resting' || on.on)) return
    else if (!on.slide && !isOnCircle(on.at, ring.middle)) onClose()
    else props.onBack()
  }

  // A call takes the finger away. A hand beside it that the screen no longer
  // counts takes nothing away.
  function onCancel({ pointerId }: PointerEvent) {
    if (pointerId === finger.current?.pointerId) onClose()
  }

  // The finger that opened the circle is on what lies under it, so all of it is
  // heard over the page.
  useEffect(() => {
    const watching = new AbortController()
    const heard = { capture: true, signal: watching.signal }
    window.addEventListener('pointerdown', onDown, heard)
    window.addEventListener('pointermove', onMove, heard)
    window.addEventListener('pointerup', onUp, heard)
    window.addEventListener('pointercancel', onCancel, heard)
    return () => watching.abort()
  })

  return lit
}
