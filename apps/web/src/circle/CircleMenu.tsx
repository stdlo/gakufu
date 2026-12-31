import { useLayoutEffect, useRef, useState } from 'react'
import { Icon } from '../icons.tsx'
import { useLeaving } from '../leaving.ts'
import type { Choice, Held } from './circles.ts'
import { placeOf, type Point } from './ring.ts'
import { SignOf } from './SignOf.tsx'
import { middleNear, useFinger, type Ring } from './useFinger.ts'

// How far the middle leans after the finger, in CSS pixels.
const LEAN = 6

// What a choice is called, where its sign says it to the eye alone.
function nameOf({ word, command }: Choice): string {
  return word || (command?.title ?? '')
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
  const { held, choices, onClose } = props
  const layer = useRef<HTMLDivElement>(null)
  const middle = useRef<HTMLDivElement>(null)
  const [ring, setRing] = useState<Ring>()

  // It is placed before the browser paints, and has the keyboard while it is
  // open.
  useLayoutEffect(() => {
    if (!layer.current) return
    setRing({ choices, middle: middleNear(layer.current, held.at) })
    const before = document.activeElement
    layer.current.focus({ preventScroll: true })
    return () => {
      if (before instanceof HTMLElement) before.focus({ preventScroll: true })
    }
  }, [held, choices])

  function enter(choice: Choice, at: Point) {
    if (choice.ring) setRing({ choices: choice.ring, middle: at, from: choice })
  }

  // A choice with choices of its own opens them in its circle's place.
  function choose(choice: Choice) {
    if (choice.ring && ring) enter(choice, ring.middle)
    else props.onChoose(choice)
  }

  // From the second circle back to the first, and from that to the page.
  function back() {
    if (ring?.from) setRing({ choices, middle: ring.middle })
    else onClose()
  }

  // The middle leans after the finger, with nothing drawn anew.
  function lean({ x, y }: Point) {
    const share = LEAN / Math.max(LEAN, Math.hypot(x, y))
    if (middle.current) {
      middle.current.style.translate = `${x * share}px ${y * share}px`
    }
  }

  const lit = useFinger({
    layer,
    held,
    ring,
    onChoose: choose,
    onEnter: enter,
    onBack: back,
    onClose,
    onLean: lean,
  })
  useLeaving(layer, true, onClose, back)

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
      {ring && (
        <div
          // Another circle opens as the first one did.
          key={ring.from ? nameOf(ring.from) : ''}
          className="circle"
          style={{ left: ring.middle.x, top: ring.middle.y }}
        >
          <div className="circle-middle" ref={middle} aria-hidden="true">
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
