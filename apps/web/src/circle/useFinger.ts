// The finger on an open circle: which choice it lights, and what it does as it
// is lifted.

import { useEffect, useRef, useState, type RefObject } from 'react'
import { keepPageStill, takeFinger } from '../stillPage.ts'
import type { Choice, Held } from './circles.ts'
import {
  awayFrom,
  between,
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
// own before they open round it, and how far, in CSS pixels, it goes in that
// time and is still resting.
const REST_MS = 300
const REST_REACH = 8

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

// A finger that is down, where it is and what it has done. `isTap` is one that
// came down on a circle that was open, and not the one that opened it. `rested`
// is where it last came to rest.
type Finger = {
  pointerId: number
  at: Point
  rested: Point
  slide: Slide
  isTap: boolean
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
    const slide = startSlide(
      at,
      middleNear(layer.current, at),
      performance.now(),
    )
    finger.current = { ...by, at, rested: at, slide, isTap: false }
  }, [held, layer])

  function choiceTo(way: Way | undefined): Choice | undefined {
    return ring?.choices.find((choice) => choice.way === way)
  }

  function meantIn(choices: Choice[], slide: Slide, at: Point) {
    return meant(
      slide,
      at,
      choices.map(({ way }) => way),
    )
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
    const slide: Slide = {
      ...startSlide(at, ring.middle, performance.now()),
      kind: 'looking',
    }
    finger.current = {
      pointerId: event.pointerId,
      at,
      rested: at,
      slide,
      isTap: true,
    }
    props.onLean(between(ring.middle, at))
    if (isOnCircle(at, ring.middle)) setLit(meantIn(ring.choices, slide, at))
  }

  function onMove(event: PointerEvent) {
    const on = finger.current
    if (!on || !ring || !layer.current || event.pointerId !== on.pointerId)
      return
    const at = { x: event.clientX, y: event.clientY }
    on.at = at
    on.slide = slideOn(on.slide, at, performance.now())
    props.onLean(between(ring.middle, at))
    const { far } = on.slide
    const into = hasTurned(on.slide, at)
      ? choiceTo(meantIn(ring.choices, on.slide, far))
      : undefined
    if (into?.ring) {
      // It may have rested on the choice a moment before it turned.
      clearTimeout(resting.current)
      const middle = middleNear(layer.current, far)
      on.slide = { ...on.slide, start: far, middle, far: at }
      props.onEnter(into, middle)
      setLit(meantIn(into.ring, on.slide, at))
      return
    }
    const way = meantIn(ring.choices, on.slide, at)
    setLit(way)
    if (way === lit && awayFrom(on.rested, at) <= REST_REACH) return
    on.rested = at
    clearTimeout(resting.current)
    const choice = choiceTo(way)
    if (choice?.ring && !on.isTap) {
      resting.current = setTimeout(() => goInto(choice), REST_MS)
    }
  }

  // Opens the choices of the choice a finger rests on, round the finger.
  function goInto(choice: Choice) {
    const on = finger.current
    if (!on || !layer.current) return
    const middle = middleNear(layer.current, on.at)
    on.slide = startSlide(on.at, middle, performance.now())
    setLit(undefined)
    props.onEnter(choice, middle)
  }
  useEffect(() => () => clearTimeout(resting.current), [])

  function onUp(event: PointerEvent) {
    const on = finger.current
    if (!on || !ring || event.pointerId !== on.pointerId) return
    clearTimeout(resting.current)
    finger.current = undefined
    // Let go where it opened, the circle stays open for a tap.
    if (on.slide.kind === 'resting') return
    const choice = choiceTo(lit)
    setLit(undefined)
    if (choice) props.onChoose(choice)
    else if (on.isTap && !isOnCircle(on.at, ring.middle)) onClose()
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
