import type { Ref } from 'react'
import { FillingRing } from './FillingRing.tsx'
import type { Point } from './ring.ts'

// How long, in milliseconds, a finger rests before the circle opens round it, as
// long as iOS takes to call a press a hold, and how far, in CSS pixels, it goes
// meanwhile and is still. One that goes on further, however slowly, is about to
// scroll.
export const HOLD_MS = 500
export const STILL = 6

// Shows a finger that a circle is about to open round it: a ring that closes in on
// it for as long as it has to rest.
export function HoldRing({ ref }: { ref: Ref<HTMLDivElement> }) {
  return (
    <div className="hold-ring" ref={ref} hidden>
      <FillingRing />
    </div>
  )
}

// Shows that ring round a finger from the moment it rests, or with no place hides
// it. Shown anew, it starts over.
export function showHoldRing(
  ring: HTMLElement | null,
  at: Point | undefined,
): void {
  if (!ring) return
  ring.hidden = true
  if (!at) return
  ring.style.left = `${at.x}px`
  ring.style.top = `${at.y}px`
  // Read, so that the browser starts the ring's motion from its beginning.
  void ring.offsetWidth
  ring.hidden = false
}
