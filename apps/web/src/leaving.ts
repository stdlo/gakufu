import { useEffect, type RefObject } from 'react'

// What can be open over the page that a press outside it closes.
const CLOSED_FROM_OUTSIDE = '[popover=auto]:popover-open, .palette, .typed-line'

// Whether something is open that has the keyboard, and that a press outside
// it closes. Neither the key nor the press is then the score's.
export function isCovered(): boolean {
  return document.querySelector(CLOSED_FROM_OUTSIDE) !== null
}

// The popover that stays open while the score is worked on, if one is open.
export function staysOver(): HTMLElement | null {
  return document.querySelector<HTMLElement>(
    '.popover[popover=manual]:popover-open',
  )
}

// Calls `onLeave` when something open over the page is left: at a press
// outside `box`, or when the focus goes to something else on the page. An
// Escape calls `onEscape` wherever the focus is, and goes no further.
// A blur that sends the focus nowhere is not leaving. Safari gives a
// pressed button no focus, so a tap on one of the box's own buttons looks
// like that, and so does putting a phone's keyboard away.
export function useLeaving(
  box: RefObject<HTMLElement | null>,
  isOpen: boolean,
  onLeave: () => void,
  onEscape: () => void,
): void {
  useEffect(() => {
    if (!isOpen) return
    const check = (event: Event) => {
      const isInside =
        event.target instanceof Node && box.current?.contains(event.target)
      if (!isInside) onLeave()
    }
    const checkKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      onEscape()
    }
    document.addEventListener('pointerdown', check)
    document.addEventListener('focusin', check)
    document.addEventListener('keydown', checkKey)
    return () => {
      document.removeEventListener('pointerdown', check)
      document.removeEventListener('focusin', check)
      document.removeEventListener('keydown', checkKey)
    }
  })
}
