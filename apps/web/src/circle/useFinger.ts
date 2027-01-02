// The finger on an open circle: which choice it lights, and what it does as it
// is lifted.

import { useEffect, useRef, useState, type RefObject } from 'react'
import { isPressAgain } from '../pointer.ts'
import { keepPageStill, liftFinger, takeFinger } from '../stillPage.ts'
import type { Opened, Shown } from './circles.ts'
import {
  awayFrom,
  between,
  choiceAt,
  isOnCircle,
  isOnMiddle,
  meant,
  middleFor,
  slideOn,
  startSlide,
  type Point,
  type Screen,
  type Slide,
  type Way,
} from './ring.ts'

// How long, in milliseconds, a finger rests on a choice that has to be rested on
// before that is lit, and how far, in CSS pixels, it goes in that time and is
// still resting.
const REST_MS = 300
const REST_REACH = 8
// How far a tap slips and is still one.
const TAP_SLIP = 14
// A choice that stands on the circle.
export type Placed = Shown & { way: Way }

// The circle that is open: its choices, where its middle stands, and what it came
// out of and goes back into.
export type Ring<One extends Placed> = {
  choices: One[]
  middle: Point
  origin: Point
}

// The screen less what covers its edges, which the padding of the circle's
// layer is.
function screenOf(layer: HTMLElement): Screen {
  const { paddingTop, paddingRight, paddingBottom, paddingLeft } =
    getComputedStyle(layer)
  return {
    left: Number.parseFloat(paddingLeft),
    top: Number.parseFloat(paddingTop),
    right: innerWidth - Number.parseFloat(paddingRight),
    bottom: innerHeight - Number.parseFloat(paddingBottom),
  }
}

// Where the middle of the circle for what is held stands: where it is known to,
// or round the finger or the pointer, whole on the screen.
export function middleOf(held: Opened, layer: HTMLElement): Point {
  return held.stands ?? middleFor(held.at, screenOf(layer))
}

// A slide of the finger that opened a circle. While viewing it goes by where it
// is on the circle, since what goes one way at once may be a scroll that began
// with a rest.
function slideFrom(at: Point, middle: Point, isReading: boolean): Slide {
  return startSlide(at, middle, performance.now(), !isReading)
}

// Whether a slide has to come to rest on a choice before lifting the finger does
// it: on one that takes music away, and while viewing on every one, since a
// scroll that began with a rest passes over them.
function hasToRestOn({ takesAway }: Shown, isReading: boolean): boolean {
  return takesAway !== undefined || isReading
}

// A finger that is down: where it came down, where it is, and where it last came
// to rest. `slide` is that of the finger that opened the circle, and one without
// came down on a circle that was open, and taps. `on` is the choice it is on, or
// the one a tap came down on, and `lit` the choice that lifting it does. One
// `onMiddle` came down on what is chosen, and one beside the circle closes it.
// One that `isAgain` the last press was not made for the circle, and chooses
// nothing.
type Finger<One> = {
  pointerId: number
  from: Point
  at: Point
  rested: Point
  slide?: Slide
  on?: One | undefined
  lit?: One | undefined
  came?: 'onMiddle' | 'beside'
  isAgain?: boolean
}

// The choice a finger has to rest on before it does anything, and how often one
// has begun to, so that each time is shown from its start.
export type Rest = { way: Way; count: number }

export function useFinger<One extends Placed>(props: {
  layer: RefObject<HTMLElement | null>
  held: Opened
  // Whether what it is for is only read, where a slip is likelier.
  isReading: boolean
  ring: Ring<One> | undefined
  // A choice the finger was lifted from, and whether it only tapped it.
  onChoose: (choice: One, isTap: boolean) => void
  // A tap on the middle.
  onMiddle: () => void
  onClose: () => void
  // Where the finger is from the middle, as it comes down and at each move.
  onLean: (by: Point) => void
}): { lit: Way | undefined; rest: Rest | undefined } {
  const { layer, held, isReading, ring, onClose } = props
  const [lit, setLit] = useState<Way>()
  const [rest, setRest] = useState<Rest>()
  const finger = useRef<Finger<One>>(undefined)
  const resting = useRef<ReturnType<typeof setTimeout>>(undefined)
  // Where the circle came from that a press has been on. The next one is for the
  // circle too, however soon it comes.
  const pressedFor = useRef<Point>(undefined)

  // The finger that opened the circle is on it from the first.
  useEffect(() => {
    const { at, by } = held
    if (!by || !layer.current) return
    const middle = middleOf(held, layer.current)
    finger.current = {
      ...by,
      from: at,
      at,
      rested: at,
      slide: slideFrom(at, middle, isReading),
    }
  }, [held, layer, isReading])

  function light(on: Finger<One>, choice: One | undefined) {
    on.lit = choice
    setLit(choice?.way)
  }

  // The choice a tap comes down on: its button, or beside that, its place.
  function tappedIn({ choices, middle }: Ring<One>, at: Point) {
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
    const at = { x: event.clientX, y: event.clientY }
    const on = tappedIn(ring, at)
    // A press beside a circle at its usual place is the page's, where on a
    // note it opens that one's circle, and closes this one as a press outside
    // anything open does. Round a finger the layer takes every press, and one
    // beside the circle closes it as it is lifted.
    const isBeside = !on && !isOnCircle(at, ring.middle)
    const isOnLayer =
      event.target instanceof Node && layer.current?.contains(event.target)
    if (isBeside && !isOnLayer) return
    keepPageStill(event.target)
    takeFinger()
    const down = { pointerId: event.pointerId, from: at, at, rested: at }
    if (isPressAgain(event) && pressedFor.current !== held.at) {
      finger.current = { ...down, isAgain: true }
      return
    }
    pressedFor.current = held.at
    finger.current = {
      ...down,
      on,
      ...(isOnMiddle(at, ring.middle) && { came: 'onMiddle' }),
      ...(isBeside && { came: 'beside' }),
    }
    props.onLean(between(ring.middle, at))
    light(finger.current, on)
  }

  function onMove(event: PointerEvent) {
    const on = finger.current
    if (!on || !ring || event.pointerId !== on.pointerId) return
    const at = { x: event.clientX, y: event.clientY }
    on.at = at
    if (on.isAgain) return
    props.onLean(between(ring.middle, at))
    if (on.slide) onSlide(on, slideOn(on.slide, at, performance.now()), ring)
    else light(on, awayFrom(on.from, at) <= TAP_SLIP ? on.on : undefined)
  }

  function onSlide(on: Finger<One>, slide: Slide, ring: Ring<One>) {
    on.slide = slide
    const { at } = on
    const ways = ring.choices.map(({ way }) => way)
    const way = meant(slide, at, ways)
    const choice = ring.choices.find((one) => one.way === way)
    const waits = choice !== undefined && hasToRestOn(choice, isReading)
    if (choice !== on.on) light(on, waits ? undefined : choice)
    else if (awayFrom(on.rested, at) <= REST_REACH) return
    on.on = choice
    on.rested = at
    clearTimeout(resting.current)
    if (!waits) {
      setRest(undefined)
      return
    }
    setRest((last) => ({ way: choice.way, count: (last?.count ?? 0) + 1 }))
    resting.current = setTimeout(() => {
      setRest(undefined)
      light(on, choice)
    }, REST_MS)
  }
  useEffect(() => () => clearTimeout(resting.current), [])

  function onUp(event: PointerEvent) {
    const on = finger.current
    if (!on || !ring || event.pointerId !== on.pointerId) return
    clearTimeout(resting.current)
    liftFinger()
    finger.current = undefined
    setLit(undefined)
    setRest(undefined)
    if (on.isAgain) {
      if (awayFrom(on.from, on.at) <= TAP_SLIP) held.onTapAgain?.(event)
      return
    }
    if (on.lit) props.onChoose(on.lit, on.slide === undefined)
    else if (on.slide) {
      // Let go where it opened, the circle stays open for a tap, and so it does
      // where a finger was on a choice that it had not come to rest on.
      if (on.slide.kind !== 'resting' && !on.on) onClose()
    } else if (on.came === 'beside') onClose()
    else if (on.came === 'onMiddle' && isOnMiddle(on.at, ring.middle)) {
      props.onMiddle()
    }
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

  return { lit, rest }
}
