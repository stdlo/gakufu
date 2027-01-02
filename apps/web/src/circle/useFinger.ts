// The finger on an open circle: which choice it lights, and what it does as it
// is lifted.

import { useEffect, useRef, useState, type RefObject } from 'react'
import { isPressAgain } from '../pointer.ts'
import { keepPageStill, liftFinger, takeFinger } from '../stillPage.ts'
import { getEditor } from '../store.ts'
import { isOfThePage, type Choice, type Held } from './circles.ts'
import {
  awayFrom,
  between,
  choiceAt,
  isOnCircle,
  meant,
  middleFor,
  slideOn,
  startSlide,
  type Point,
  type Screen,
  type Slide,
  type Way,
} from './ring.ts'

// How long, in milliseconds, a finger rests on a choice that has choices of its
// own before they open round it, and on one that has to be rested on before that
// is lit, and how far, in CSS pixels, it goes in that time and is still resting.
const REST_MS = 300
const REST_REACH = 8
// How far a tap slips and is still one.
const TAP_SLIP = 14
// How far from where a finger came down it is back there, which the middle of
// a circle is to the hand.
const WAY_BACK = 30

// The choices that are open, those of what is held, or the ones that one of
// them has, which `from` then is, with `outer` where the circle it is on
// stands again on the way back. They come out of `origin` and go back into
// it, but for a circle that stands again, which comes out of `opens`.
export type Ring = {
  choices: Choice[]
  middle: Point
  origin: Point
  opens?: Point
  from?: Choice
  outer?: { middle: Point; origin: Point }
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

// Where a circle opened at a point stands on the screen, whole.
function middleNear(layer: HTMLElement, at: Point): Point {
  return middleFor(at, screenOf(layer))
}

// Where the middle of the circle for what is held stands.
export function middleOf(held: Held, layer: HTMLElement): Point {
  return held.stands ?? middleNear(layer, held.at)
}

// A slide of the finger that opened a circle. While viewing it goes by where it
// is on the circle, since what goes one way at once may be a scroll that began
// with a rest.
function slideFrom(at: Point, middle: Point): Slide {
  const mayKnow = getEditor().mode.name !== 'view'
  return startSlide(at, middle, performance.now(), mayKnow)
}

// Whether a slide has to come to rest on a choice before lifting the finger does
// it: on one that takes music away, and while viewing on every one that is for
// the music, since a scroll that began with a rest passes over them.
function hasToRestOn({ takesAway }: Choice, { kind }: Held): boolean {
  const isViewing = getEditor().mode.name === 'view'
  return takesAway !== undefined || (isViewing && !isOfThePage(kind))
}

// A finger that is down: where it came down, where it is, and where it last came
// to rest. `slide` is that of the finger that opened the circle, and one without
// came down on a circle that was open, and taps. `on` is the choice it is on,
// or the one a tap came down on, `isOnWayBack` whether it is where a rest goes
// back to the circle before, and `lit` the choice that lifting it does. One that
// `isAgain` the last press was not made for the circle, and chooses nothing.
type Finger = {
  pointerId: number
  from: Point
  at: Point
  rested: Point
  slide?: Slide
  on?: Choice | undefined
  isOnWayBack?: boolean
  lit?: Choice | undefined
  isAgain?: boolean
}

// The choice a finger has to rest on before it does anything, or the middle
// where the way back is no choice, and how often one has begun to, so that
// each time is shown from its start.
export type Rest = { way: Way | 'middle'; count: number }

export function useFinger(props: {
  layer: RefObject<HTMLElement | null>
  held: Held
  ring: Ring | undefined
  // A choice the finger was lifted from, and whether it only tapped it.
  onChoose: (choice: Choice, isTap: boolean) => void
  // One it goes on into the choices of, which open round a point.
  onEnter: (choice: Choice, middle: Point) => void
  // Lifted from the middle, where it gives up, or rested on the way back. It
  // says where the circle that is open then stands.
  onBack: () => Point | undefined
  onClose: () => void
  // Where the finger is from the middle, as it comes down and at each move.
  onLean: (by: Point) => void
}): { lit: Way | undefined; rest: Rest | undefined } {
  const { layer, held, ring, onClose } = props
  const [lit, setLit] = useState<Way>()
  const [rest, setRest] = useState<Rest>()
  const finger = useRef<Finger>(undefined)
  const resting = useRef<ReturnType<typeof setTimeout>>(undefined)
  // What is held that a press on the circle has been for. The next one is for the
  // circle too, however soon it comes.
  const pressedFor = useRef<Held>(undefined)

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
      slide: slideFrom(at, middle),
    }
  }, [held, layer])

  function light(on: Finger, choice: Choice | undefined) {
    on.lit = choice
    setLit(choice?.way)
  }

  // The choice a slide means, and whether it is on the way back from the
  // choices of a choice: on Back, which it also is back where it came down,
  // or in the middle of a circle that has a choice where Back would stand,
  // once it has been somewhere else.
  function meantIn({ choices, middle, from }: Ring, slide: Slide, at: Point) {
    const ways = choices.map(({ way }) => way)
    const way = meant(slide, at, ways)
    const back = choices.find((choice) => choice.goesBack)
    const isWhereItBegan =
      slide.kind !== 'resting' && awayFrom(slide.began, at) < WAY_BACK
    const choice = isWhereItBegan
      ? back
      : choices.find((choice) => choice.way === way)
    const isInMiddle =
      slide.kind !== 'resting' && awayFrom(middle, at) < WAY_BACK
    const isOnWayBack =
      from !== undefined && (back ? choice === back : isInMiddle)
    return { choice, isOnWayBack }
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
    if (isPressAgain(event) && pressedFor.current !== held) {
      finger.current = { ...down, isAgain: true }
      return
    }
    pressedFor.current = held
    finger.current = { ...down, on }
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

  function onSlide(on: Finger, slide: Slide, ring: Ring) {
    on.slide = slide
    const { at } = on
    const { choice, isOnWayBack } = meantIn(ring, slide, at)
    const isWhereItWas = choice === on.on && isOnWayBack === on.isOnWayBack
    const waits = choice !== undefined && hasToRestOn(choice, held)
    if (!isWhereItWas) light(on, waits && !isOnWayBack ? undefined : choice)
    else if (awayFrom(on.rested, at) <= REST_REACH) return
    on.on = choice
    on.isOnWayBack = isOnWayBack
    on.rested = at
    clearTimeout(resting.current)
    if (!isOnWayBack && !choice?.ring && !waits) {
      setRest(undefined)
      return
    }
    const way = choice?.way ?? 'middle'
    setRest((last) => ({ way, count: (last?.count ?? 0) + 1 }))
    resting.current = setTimeout(() => {
      setRest(undefined)
      if (isOnWayBack) goBack(on, slide)
      else if (choice?.ring) goInto(on, slide, choice)
      else light(on, choice)
    }, REST_MS)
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

  // Goes back to the circle before with the finger still down, which rests
  // there as it did when that circle first opened, and goes on choosing.
  function goBack(on: Finger, { began }: Slide) {
    on.on = undefined
    on.isOnWayBack = false
    light(on, undefined)
    const middle = props.onBack()
    if (middle) on.slide = { ...slideFrom(on.at, middle), began }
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
    // Let go where it opened, the circle stays open for a tap, and so it does
    // where a finger was on a choice that it had not come to rest on.
    else if (on.slide && (on.slide.kind === 'resting' || on.on)) return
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

  return { lit, rest }
}
