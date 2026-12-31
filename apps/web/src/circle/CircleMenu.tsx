import { useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Icon } from '../icons.tsx'
import { useLeaving } from '../leaving.ts'
import type { Choice, Held } from './circles.ts'
import { part } from './parting.ts'
import { between, placeOf, type Point } from './ring.ts'
import { SignOf } from './SignOf.tsx'
import { middleNear, useFinger, type Ring } from './useFinger.ts'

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

// The middle of what is selected, which a choice changes, where it is in sight.
function middleOfSelected(): Point | undefined {
  const mark = document.querySelector('.overlay :is(.selected, .measure)')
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
  onChoose: (choice: Choice) => void
  onClose: () => void
}) {
  const { held, choices } = props
  const layer = useRef<HTMLDivElement>(null)
  const circle = useRef<HTMLDivElement>(null)
  const middleBox = useRef<HTMLDivElement>(null)
  const [ring, setRing] = useState<Ring>()

  // It is placed before the browser paints, and has the keyboard while it is
  // open, each circle of it anew, since what was pressed goes with its circle.
  useLayoutEffect(() => {
    if (!layer.current) return
    const middle = middleNear(layer.current, held.at)
    setRing({ choices, middle, origin: held.at })
    const before = document.activeElement
    return () => {
      if (before instanceof HTMLElement) before.focus({ preventScroll: true })
    }
  }, [held, choices])
  useLayoutEffect(() => layer.current?.focus({ preventScroll: true }), [ring])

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
    const { ring: choices } = choice
    flushSync(() => setRing({ choices, middle, origin, from: choice }))
  }

  // A choice with choices of its own opens them in its circle's place.
  function choose(choice: Choice) {
    if (choice.ring && ring) {
      enter(choice, ring.middle)
      return
    }
    go(() => middleOfSelected() ?? held.at, choice)
    props.onChoose(choice)
  }

  function close() {
    if (ring) go(() => ring.origin)
    props.onClose()
  }

  // From the second circle back to the first, and from that to the page.
  function back() {
    if (!ring?.from) {
      close()
      return
    }
    go(() => ring.origin)
    setRing({ choices, middle: ring.middle, origin: ring.middle })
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

  const lit = useFinger({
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
  const from = ring && between(ring.middle, ring.origin)
  const litChoice = ring?.choices.find(({ way }) => way === lit)
  return (
    <div
      className="circle-layer"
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
          ref={circle}
          style={{
            left: ring.middle.x,
            top: ring.middle.y,
            transformOrigin: `${from.x}px ${from.y}px`,
          }}
        >
          <div className="circle-plate" />
          <div className="circle-middle" ref={middleBox} aria-hidden="true">
            {litChoice ? nameOf(litChoice) : <Icon name="close" />}
          </div>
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
                  if (detail === 0) choose(choice)
                }}
              >
                <SignOf sign={choice.sign} />
                {choice.word && <span className="word">{choice.word}</span>}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
