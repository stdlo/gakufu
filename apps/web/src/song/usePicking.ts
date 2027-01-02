import type { LinePlace } from '@gakufu/song'
import { useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import type { Opened } from '../circle/circles.ts'
import { HOLD_MS, showHoldRing, STILL } from '../circle/HoldRing.tsx'
import { TAP_OPENS_CIRCLE_WHILE_READING } from '../circle/reading.ts'
import { awayFrom, type Point } from '../circle/ring.ts'
import { outOf, usualPlace } from '../circle/usualPlace.ts'
import { asksForOwnMenu } from '../ownMenu.ts'
import { keepPageStill, takeFinger } from '../stillPage.ts'

// A line of the sheet that was touched, or one chord of it.
export type Picked = LinePlace & {
  // The section it is drawn in, which for one that is only named again is not
  // the one it stands in.
  drawnIn: number
  // The chord, by its number in the line.
  chord?: number
  // The chord that a line was taken from, which can then be taken again.
  wasOn?: number
}

// How a line says where it stands, for `pickedUnder` to read.
export function placeSaid(drawnIn: number, { section, line }: LinePlace) {
  return [drawnIn, section, line].join(' ')
}

function pickedUnder(target: EventTarget | null): Picked | undefined {
  if (!(target instanceof Element)) return undefined
  const said = target.closest<HTMLElement>('[data-place]')?.dataset.place
  if (said === undefined) return undefined
  const [drawnIn = 0, section = 0, line = 0] = said.split(' ').map(Number)
  const chord = target.closest<HTMLElement>('.chord')?.dataset.chord
  const place = { drawnIn, section, line }
  return chord === undefined ? place : { ...place, chord: Number(chord) }
}

// All of the line that a chord stands in.
export function wholeLine({ chord, ...place }: Picked): Picked {
  return chord === undefined ? place : { ...place, wasOn: chord }
}

function areSame(one: Picked, other: Picked | undefined): boolean {
  return (
    one.drawnIn === other?.drawnIn &&
    one.line === other.line &&
    one.chord === other.chord
  )
}

// What of a song a finger touches, as on a score: a tap picks the chord or the
// line it is on, and while the song is changed opens its circle, a second tap on a
// chord takes its line, and a finger that rests opens the circle round itself. A
// right click opens the same choices as a menu.
export function usePicking(on: {
  // Whether a tap changes what it is on.
  isEditing: boolean
  // Whether a finger that rests opens anything, as it does not on the full screen.
  canHold: boolean
  onPicked: (picked: Picked) => void
}) {
  const [picked, setPicked] = useState<Picked>()
  const [held, setHeld] = useState<Opened>()
  const ring = useRef<HTMLDivElement>(null)
  const contact = useRef<{
    at: Point
    resting: ReturnType<typeof setTimeout>
  }>(undefined)

  // It is marked on the sheet before the circle is placed, which keeps clear of it.
  function pick(what: Picked, opened?: () => Opened) {
    flushSync(() => setPicked(what))
    on.onPicked(what)
    setHeld(opened?.())
  }

  function letGo() {
    setPicked(undefined)
    setHeld(undefined)
  }

  function onTap({ target, clientX: x, clientY: y }: React.MouseEvent) {
    const found = pickedUnder(target)
    if (!found) return letGo()
    const isAgain = found.chord !== undefined && areSame(found, picked)
    const opens = on.isEditing || TAP_OPENS_CIRCLE_WHILE_READING
    pick(
      isAgain ? wholeLine(found) : found,
      opens
        ? () => ({ at: { x, y }, place: 'usual', stands: usualPlace() })
        : undefined,
    )
  }

  function endHold() {
    clearTimeout(contact.current?.resting)
    contact.current = undefined
    showHoldRing(ring.current, undefined)
  }

  function onPointerDown(event: React.PointerEvent) {
    endHold()
    const { target, pointerId, clientX: x, clientY: y } = event
    const found = pickedUnder(target)
    const isFinger = event.pointerType !== 'mouse' && event.isPrimary
    if (!found || !isFinger || !on.canHold) return
    const at = { x, y }
    showHoldRing(ring.current, at)
    const resting = setTimeout(() => {
      endHold()
      keepPageStill(target)
      takeFinger()
      pick(found, () => ({ at, place: 'finger', by: { pointerId } }))
    }, HOLD_MS)
    contact.current = { at, resting }
  }

  function onPointerMove({ clientX: x, clientY: y }: React.PointerEvent) {
    const from = contact.current
    if (from && awayFrom(from.at, { x, y }) > STILL) endHold()
  }

  function onContextMenu(event: React.MouseEvent) {
    if (!asksForOwnMenu(event)) {
      // A finger's own rest opens the circle, and never the browser's menu.
      event.preventDefault()
      return
    }
    const found = pickedUnder(event.target)
    if (!found) return
    const at = { x: event.clientX, y: event.clientY }
    pick(found, () => ({ at, place: 'pointer' }))
  }

  return {
    picked,
    held,
    ring,
    onTap,
    letGo,
    // Opens the circle for what is picked, out of a button.
    openFrom: (button: Element) => setHeld(outOf(button)),
    // Something else is picked, with its circle where that of the last stood.
    take(what: Picked, stands: Point) {
      setPicked(what)
      setHeld((now) => now && { at: now.at, place: now.place, stands })
    },
    close: () => setHeld(undefined),
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: endHold,
      onPointerCancel: endHold,
      onContextMenu,
    },
  }
}
