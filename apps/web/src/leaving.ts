import { useEffect, type RefObject } from 'react'
import { openOver } from './Popover.tsx'

// What has the keyboard while it is open over the page.
const COVERS = '[popover=auto]:popover-open, .palette, .typed-line'
// What a press outside it closes: all of those, and a score's menu.
const CLOSED_FROM_OUTSIDE = `${COVERS}, .menu:has([role=menu])`

// Whether something is open that has the keyboard, so that no key is the
// score's.
export function isCovered(): boolean {
  return document.querySelector(COVERS) !== null
}

// The popover that stays open while the score is worked on, if one is open.
export function staysOver(): HTMLElement | null {
  return document.querySelector<HTMLElement>(
    '.popover[popover=manual]:popover-open',
  )
}

// What `useLeaving` has open. The browser closes a popover itself.
const leaving = new Set<{
  box: RefObject<HTMLElement | null>
  onLeave: () => void
}>()

// Whether something is in `box`, or in a popover that is open over it: Help
// opened from a “?” in the box leaves the box as it is under it.
function isWithin(box: Element | null, target: EventTarget | null): boolean {
  if (!box || !(target instanceof Node)) return false
  return (
    box.contains(target) ||
    openOver(box).some((popover) => popover.contains(target))
  )
}

// Whether a press does nothing but close what is open over the page. The
// button of something else that opens is the exception: that opens in its
// place. So is the button of the open popover, which closes it by itself.
function onlyCloses(target: EventTarget | null): boolean {
  const open = [...document.querySelectorAll(CLOSED_FROM_OUTSIDE)]
  if (open.length === 0 || open.some((box) => isWithin(box, target))) {
    return false
  }
  const button = target instanceof Element ? target.closest('button') : null
  const opens = button?.getAttribute('aria-expanded') === 'false'
  return !opens && !button?.hasAttribute('popovertarget')
}

// Makes a press outside what is open over the page close it, and do nothing
// else wherever it falls: what is pressed never hears of it. It is called
// once, before anything of the page listens.
export function closeOnPressOutside(): void {
  let isOnlyClosing = false
  const keepFromPage = (event: MouseEvent) => {
    if (!isOnlyClosing) return
    event.preventDefault()
    event.stopPropagation()
  }
  window.addEventListener(
    'pointerdown',
    (event) => {
      isOnlyClosing = onlyCloses(event.target)
      keepFromPage(event)
      for (const { box, onLeave } of [...leaving]) {
        if (!isWithin(box.current, event.target)) onLeave()
      }
    },
    { capture: true },
  )
  window.addEventListener('mousedown', keepFromPage, { capture: true })
  window.addEventListener(
    'pointermove',
    (event) => {
      if (event.buttons !== 0) keepFromPage(event)
    },
    { capture: true },
  )
  window.addEventListener(
    'click',
    (event) => {
      // A key that presses a button is a click with no presses counted.
      if (event.detail > 0) keepFromPage(event)
    },
    { capture: true },
  )
}

// Calls `onLeave` when something open over the page is left: at a press
// outside `box`, or when the focus goes to something else on the page. An
// Escape calls `onEscape` wherever the focus is, and goes no further, but
// while a popover is open over the box it closes that and no more.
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
    const left = { box, onLeave }
    const checkFocus = (event: FocusEvent) => {
      if (!isWithin(box.current, event.target)) onLeave()
    }
    const checkKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (box.current && openOver(box.current).length > 0) return
      event.stopPropagation()
      onEscape()
    }
    leaving.add(left)
    document.addEventListener('focusin', checkFocus)
    document.addEventListener('keydown', checkKey)
    return () => {
      leaving.delete(left)
      document.removeEventListener('focusin', checkFocus)
      document.removeEventListener('keydown', checkKey)
    }
  })
}
