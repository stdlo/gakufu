import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { flushSync } from 'react-dom'
import { Icon } from '../icons.tsx'
import { useLeaving } from '../leaving.ts'
import { FillingRing } from './FillingRing.tsx'
import { isOfThePage, type Choice, type Held } from './circles.ts'
import { part } from './parting.ts'
import { across, between, placeOf, type Point } from './ring.ts'
import { SignOf } from './SignOf.tsx'
import { middleNear, useFinger, type Ring } from './useFinger.ts'
import { buttonPlace } from './usualPlace.ts'

// What a choice is called, where its sign says it to the eye alone.
function nameOf({ word, command }: Choice): string {
  return word || (command?.title ?? '')
}

const CENTRE = { x: 0, y: 0 }
// How far, in CSS pixels, what leans after the finger goes at most.
const LEAN = 8

// Leans something after a finger: a third of the way to it, and never far.
function leanTo(
  box: HTMLElement,
  finger: { x: number; y: number; away: number },
): void {
  const share = Math.min(1 / 3, LEAN / finger.away)
  box.style.setProperty(
    '--lean',
    `${finger.x * share}px, ${finger.y * share}px`,
  )
}

const SELECTED = '.overlay :is(.selected, .measure)'
// How far, in CSS pixels, a circle at its usual place reaches up from its
// middle, with room to see what it is for over it.
const CLEAR_OVER = 150

// Brings what is selected out from under a circle at its usual place, by as
// much scrolling as the page has.
function keepInSight(middle: Point): void {
  const mark = document.querySelector(SELECTED)
  const sheet = mark?.closest('.sheet')
  if (!mark || !sheet) return
  const { bottom } = mark.getBoundingClientRect()
  const hidden = bottom - (middle.y - CLEAR_OVER)
  if (hidden > 0) sheet.scrollBy({ top: hidden })
}

// The way back from the choices of a choice, across from where that stands, so
// that a finger that goes back the way it came is on it. A circle that has a
// choice there keeps it, and its middle is the way back alone.
function withWayBack(from: Choice): Choice[] {
  const way = across(from.way)
  const choices = from.ring ?? []
  if (choices.some((choice) => choice.way === way)) return choices
  return [
    ...choices,
    { way, word: 'Back', sign: { icon: 'back' }, goesBack: true },
  ]
}

// The middle of what is selected, which a choice changes, where it is in sight.
function middleOfSelected(): Point | undefined {
  const mark = document.querySelector(SELECTED)
  if (!mark) return undefined
  const { left, top, width, height } = mark.getBoundingClientRect()
  const at = { x: left + width / 2, y: top + height / 2 }
  const isInSight =
    at.x > 0 && at.x < innerWidth && at.y > 0 && at.y < innerHeight
  return isInSight ? at : undefined
}

// The circle of choices round what a finger holds. A slide lights a choice and
// letting go does it. Let go where it opened, the circle stays, and a tap does
// what a slide does, or the keys do.
export function CircleMenu(props: {
  held: Held
  label: string
  choices: Choice[]
  // Whether the circle stays open for another.
  onChoose: (choice: Choice, stays: boolean) => void
  onClose: () => void
}) {
  const { held, choices } = props
  const layer = useRef<HTMLDivElement>(null)
  const circle = useRef<HTMLDivElement>(null)
  const middleBox = useRef<HTMLDivElement>(null)
  const [ring, setRing] = useState<Ring>()

  // It is placed before the browser paints, and has the keyboard while it is
  // open, each circle of it anew, since what was pressed goes with its circle.
  // Round a finger it comes out of the finger, and at its usual place out of
  // the round button, which it is while it is open.
  const isRoundFinger = held.place === 'finger'
  useLayoutEffect(() => {
    if (!layer.current) return
    const middle = middleNear(layer.current, held.at)
    const origin = isRoundFinger ? held.at : (buttonPlace() ?? held.at)
    setRing({ choices, middle, origin })
    if (!isRoundFinger) keepInSight(middle)
    const before = document.activeElement
    return () => {
      if (before instanceof HTMLElement) before.focus({ preventScroll: true })
    }
  }, [held, choices, isRoundFinger])
  useLayoutEffect(() => layer.current?.focus({ preventScroll: true }), [ring])

  // Its place is worked out from the size of the screen as it opens, so it goes
  // once that is another one.
  const leave = useEffectEvent(() => props.onClose())
  useEffect(() => {
    const watching = new AbortController()
    window.addEventListener('resize', () => leave(), {
      signal: watching.signal,
    })
    return () => watching.abort()
  }, [])

  // A circle left open where a finger held belongs to that place on the page,
  // and goes once the page is scrolled from under it.
  useEffect(() => {
    if (!isRoundFinger) return
    const watching = new AbortController()
    document.addEventListener('scroll', () => props.onClose(), {
      capture: true,
      passive: true,
      signal: watching.signal,
    })
    return () => watching.abort()
  })

  function go(goal: () => Point, chosen?: Choice) {
    if (!circle.current || !ring) return
    const { middle } = ring
    part(circle.current, () => between(middle, goal()), chosen?.way)
    // It goes once, whatever else then closes it.
    circle.current = null
  }

  // The choices of a choice come out of where that stands.
  function enter(choice: Choice, middle: Point) {
    if (!choice.ring || !ring) return
    const { x, y } = placeOf(choice.way)
    const origin = { x: ring.middle.x + x, y: ring.middle.y + y }
    go(() => origin)
    // At once, so that the finger's next move is not read by the last circle.
    const inner = withWayBack(choice)
    const outer = { middle: ring.middle, origin: ring.origin }
    flushSync(() =>
      setRing({ choices: inner, middle, origin, from: choice, outer }),
    )
  }

  // A choice with choices of its own opens them in its circle's place. One that
  // is made again and again is tapped on where the circle hides nothing of what
  // it changes, and while notes are written each choice is the last.
  function choose(choice: Choice, isTap: boolean) {
    if (choice.goesBack) {
      back()
      return
    }
    if (choice.ring && ring) {
      enter(choice, ring.middle)
      return
    }
    if (choice.isRepeated && isTap && !isRoundFinger && !held.writing) {
      props.onChoose(choice, true)
      return
    }
    // What is done to a note falls into it, and what is done for the page
    // goes back where the circle came from.
    const { origin } = ring ?? { origin: held.at }
    const changes = isOfThePage(held.kind) ? undefined : middleOfSelected
    go(() => changes?.() ?? origin, choice)
    props.onChoose(choice, false)
  }

  function close() {
    if (ring) go(() => ring.origin)
    props.onClose()
  }

  // From the second circle back to the first, and from that to the page. The
  // second goes into the choice it came out of, and the first comes out of that
  // where it stood, at once, so that a finger that is still down goes on
  // choosing on it. It says where the circle that is open then stands.
  function back(): Point | undefined {
    if (!ring?.from) {
      close()
      return undefined
    }
    const { origin, outer = ring } = ring
    go(() => origin)
    flushSync(() => setRing({ ...outer, choices, opens: origin }))
    return outer.middle
  }

  // The middle leans after the finger, and so does the choice that is lit, with
  // nothing drawn anew.
  function lean(finger: Point) {
    if (!circle.current || !middleBox.current || !ring) return
    leanTo(middleBox.current, between(CENTRE, finger))
    const buttons = circle.current.querySelectorAll('button')
    for (const [nth, { way }] of ring.choices.entries()) {
      const button = buttons[nth]
      if (button) leanTo(button, between(placeOf(way), finger))
    }
  }

  const { lit, rest } = useFinger({
    layer,
    held,
    ring,
    onChoose: choose,
    onEnter: enter,
    onBack: back,
    onClose: close,
    onLean: lean,
  })
  useLeaving(layer, true, close, back)

  // No key reaches the score. The arrows go round the choices.
  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key === 'Escape') return
    event.stopPropagation()
    const items = [
      ...(layer.current?.querySelectorAll<HTMLElement>('[role^=menuitem]') ??
        []),
    ]
    const now = items.findIndex((item) => item === document.activeElement)
    const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }
    const step = Object.entries(by).find(([key]) => key === event.key)?.[1]
    if (step === undefined) return
    event.preventDefault()
    const next = now < 0 && step < 0 ? -1 : now + step
    items.at(next % items.length)?.focus()
  }

  // What the circle comes out of, from its middle.
  const from = ring && between(ring.middle, ring.opens ?? ring.origin)
  const litChoice = ring?.choices.find(({ way }) => way === lit)
  // Where no choice is the way back, the middle alone is, and says so.
  const isWayBack =
    ring?.from !== undefined && !ring.choices.some(({ goesBack }) => goesBack)
  return (
    <div
      className="circle-layer"
      data-place={held.place}
      ref={layer}
      role="menu"
      aria-label={ring?.from ? nameOf(ring.from) : props.label}
      tabIndex={-1}
      onKeyDown={onKeyDown}
    >
      {ring && from && (
        <div
          // Another circle opens as the first one did.
          key={ring.from ? nameOf(ring.from) : ''}
          className="circle"
          data-inner={ring.from ? '' : undefined}
          ref={circle}
          style={{
            left: ring.middle.x,
            top: ring.middle.y,
            transformOrigin: `${from.x}px ${from.y}px`,
          }}
        >
          <div className="circle-plate" data-lies-over="opened" />

          {ring.choices.map((choice) => {
            const { x, y } = placeOf(choice.way)
            return (
              <button
                key={choice.way}
                role={
                  choice.isOn === undefined ? 'menuitem' : 'menuitemcheckbox'
                }
                aria-checked={choice.isOn}
                aria-haspopup={choice.ring ? 'menu' : undefined}
                aria-label={nameOf(choice)}
                tabIndex={-1}
                data-way={choice.way}
                data-lit={choice === litChoice || undefined}
                style={{ left: x, top: y }}
                // A finger's press is read where it is lifted. A key, and a
                // screen reader, click with no press.
                onClick={({ detail }) => {
                  if (detail === 0) choose(choice, true)
                }}
              >
                <SignOf sign={choice.sign} />
                {choice.word && <span className="word">{choice.word}</span>}
                {choice.way === rest?.way && (
                  <span className="circle-rest" key={rest.count}>
                    <FillingRing />
                  </span>
                )}
              </button>
            )
          })}
          <div
            className="circle-middle"
            data-names-choice={litChoice ? '' : undefined}
            ref={middleBox}
            {...(isWayBack
              ? { role: 'menuitem', 'aria-label': 'Back', tabIndex: -1 }
              : { 'aria-hidden': true })}
            onClick={({ detail }) => {
              if (detail === 0) back()
            }}
            onKeyDown={({ key }) => {
              if (key === 'Enter' || key === ' ') back()
            }}
          >
            {rest?.way === 'middle' && (
              <span className="circle-rest" key={rest.count}>
                <FillingRing />
              </span>
            )}
            {litChoice ? (
              nameOf(litChoice)
            ) : ring.from ? (
              <>
                <Icon name="back" />
                {nameOf(ring.from)}
              </>
            ) : (
              <Icon name="close" />
            )}
          </div>
        </div>
      )}
    </div>
  )
}
