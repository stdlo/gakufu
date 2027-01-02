import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { Icon } from '../icons.tsx'
import { useLeaving } from '../leaving.ts'
import { FillingRing } from './FillingRing.tsx'
import type { Opened } from './circles.ts'
import { part } from './parting.ts'
import { between, placeOf, type Point } from './ring.ts'
import { SignOf } from './SignOf.tsx'
import { CHOSEN } from './standing.ts'
import { middleOf, useFinger, type Placed, type Ring } from './useFinger.ts'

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
  const mark = document.querySelector(CHOSEN)
  if (!mark) return undefined
  const { left, top, width, height } = mark.getBoundingClientRect()
  const at = { x: left + width / 2, y: top + height / 2 }
  const isInSight =
    at.x > 0 && at.x < innerWidth && at.y > 0 && at.y < innerHeight
  return isInSight ? at : undefined
}

// The circle of choices round what a finger holds. A slide lights a choice and
// letting go does it. Let go where it opened, the circle stays, and a tap does
// what a slide does, or the keys do. Its middle names what is chosen, and a tap
// there takes something else.
export function CircleMenu<One extends Placed>(props: {
  held: Opened
  isReading: boolean
  // Whether each choice is the last, as while notes are written.
  closesAtOnce?: boolean
  label: string
  choices: One[]
  // What is chosen, and what a tap on that takes, where it takes anything.
  chosen: { name: string; next?: string | undefined }
  // Whether the circle stays open for another, and the button that was chosen.
  onChoose: (choice: One, stays: boolean, button?: HTMLElement) => void
  // Given where the middle stands, for what is taken to have its circle there.
  onTake: (middle: Point) => void
  onClose: () => void
}) {
  const { held, choices, chosen } = props
  const layer = useRef<HTMLDivElement>(null)
  const circle = useRef<HTMLDivElement>(null)
  const middleBox = useRef<HTMLDivElement>(null)
  const [place, setPlace] = useState<Omit<Ring<One>, 'choices'>>()
  const ring = place && { ...place, choices }

  // It is placed before the browser paints, comes out of what opened it, and has
  // the keyboard while it is open.
  const isRoundFinger = held.place !== 'usual'
  useLayoutEffect(() => {
    if (!layer.current) return
    setPlace({ middle: middleOf(held, layer.current), origin: held.at })
  }, [held])
  useLayoutEffect(() => {
    const before = document.activeElement
    layer.current?.focus({ preventScroll: true })
    return () => {
      if (before instanceof HTMLElement) before.focus({ preventScroll: true })
    }
  }, [])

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
  // and goes once the page is scrolled from under it. A browser tells of a scroll
  // that moved nothing too, as where the page is at its end.
  useEffect(() => {
    const page = document.querySelector('.sheet, .song')
    if (!isRoundFinger || !page) return
    const from = page.scrollTop
    const watching = new AbortController()
    page.addEventListener(
      'scroll',
      () => {
        if (page.scrollTop !== from) leave()
      },
      { passive: true, signal: watching.signal },
    )
    return () => watching.abort()
  }, [isRoundFinger])

  function go(goal: () => Point, chosen?: Placed) {
    if (!circle.current || !ring) return
    const { middle } = ring
    part(circle.current, () => between(middle, goal()), chosen?.way)
    // It goes once, whatever else then closes it.
    circle.current = null
  }

  // One that is made again and again is tapped on where the circle hides nothing
  // of what it changes, and while notes are written each choice is the last. What
  // is done to a note falls into it.
  function choose(choice: One, isTap: boolean) {
    if (choice.isRepeated && isTap && !isRoundFinger && !props.closesAtOnce) {
      props.onChoose(choice, true)
      return
    }
    const button = circle.current?.querySelector<HTMLElement>(
      `[data-way="${choice.way}"]`,
    )
    go(() => middleOfSelected() ?? held.at, choice)
    props.onChoose(choice, false, button ?? undefined)
  }

  function close() {
    if (ring) go(() => ring.origin)
    props.onClose()
  }

  function take() {
    if (ring && chosen.next) props.onTake(ring.middle)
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
    isReading: props.isReading,
    ring,
    onChoose: choose,
    onMiddle: take,
    onClose: close,
    onLean: lean,
  })
  useLeaving(layer, true, close, close)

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
      data-place={held.place}
      ref={layer}
      role="menu"
      aria-label={props.label}
      tabIndex={-1}
      onKeyDown={onKeyDown}
      // The press of a finger that is still down is no right click.
      onContextMenu={(event) => {
        if (held.place !== 'pointer') event.preventDefault()
      }}
    >
      {ring && from && (
        <div
          className="circle"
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
                aria-label={choice.word}
                aria-disabled={choice.idle === undefined ? undefined : true}
                aria-description={choice.idle}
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
                <span className="word">{choice.word}</span>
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
            role="menuitem"
            aria-label={
              chosen.next
                ? `${chosen.name}. Take the ${chosen.next}`
                : chosen.name
            }
            tabIndex={-1}
            onClick={({ detail }) => {
              if (detail === 0) take()
            }}
            onKeyDown={({ key }) => {
              if (key === 'Enter' || key === ' ') take()
            }}
          >
            {litChoice ? (
              litChoice.word
            ) : (
              <>
                <strong>{chosen.name}</strong>
                {chosen.next && (
                  <span>
                    <Icon name="turnInto" />
                    {chosen.next}
                  </span>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
