// A finger drawn sideways across the page, which goes to another score of a
// list and does not turn the page.

import { useRef } from 'react'

// How far a finger goes sideways, in CSS pixels, and how much further than
// up or down.
const SWIPE = 60
const SWIPE_SLANT = 2

export function useSwipe(onSwipe: (direction: 1 | -1) => void) {
  const swipe = useRef<{ pointerId: number; x: number; y: number }>(undefined)

  function onPointerUp(event: React.PointerEvent): void {
    const from = swipe.current
    swipe.current = undefined
    if (from?.pointerId !== event.pointerId) return
    const across = event.clientX - from.x
    const along = event.clientY - from.y
    const isSideways =
      Math.abs(across) >= SWIPE &&
      Math.abs(across) > SWIPE_SLANT * Math.abs(along)
    // As a page is turned: drawn to the left, it goes on.
    if (isSideways) onSwipe(across < 0 ? 1 : -1)
  }

  return {
    onPointerDown(event: React.PointerEvent): void {
      const isFinger = event.pointerType !== 'mouse' && event.isPrimary
      swipe.current = isFinger
        ? { pointerId: event.pointerId, x: event.clientX, y: event.clientY }
        : undefined
    },
    onPointerUp,
    onPointerCancel(): void {
      swipe.current = undefined
    },
  }
}
