import { useEffect, type RefObject } from 'react'

// Calls back when something open over the page is left: at a press
// outside `box`, or when the focus goes to something else on the page.
// A blur that sends the focus nowhere is not leaving. Safari gives a
// pressed button no focus, so a tap on one of the box's own buttons looks
// like that, and so does putting a phone's keyboard away.
export function useLeaving(
  box: RefObject<HTMLElement | null>,
  isOpen: boolean,
  onLeave: () => void,
): void {
  useEffect(() => {
    if (!isOpen) return
    const check = (event: Event) => {
      const isInside =
        event.target instanceof Node && box.current?.contains(event.target)
      if (!isInside) onLeave()
    }
    document.addEventListener('pointerdown', check)
    document.addEventListener('focusin', check)
    return () => {
      document.removeEventListener('pointerdown', check)
      document.removeEventListener('focusin', check)
    }
  })
}
