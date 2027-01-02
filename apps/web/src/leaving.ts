import { useEffect, type RefObject } from 'react'
import { noteScreen } from './helpOn.ts'
import { hearsBack, useSystemBack } from './systemBack.ts'

// What has the keyboard while it is open over the page.
const COVERS =
  '[popover=auto]:popover-open, .menu [role=menu], .palette, .find-line, .plus-sheet'
// What a press outside it closes: all of those, and with a menu its button.
const CLOSED_FROM_OUTSIDE = `${COVERS}, .menu:has([role=menu])`

// Whether something is open that has the keyboard.
export function hasOpened(): boolean {
  return document.querySelector(COVERS) !== null
}

// Whether the tools stand over the screen, which stays as it was under them.
export function isUnderTools(): boolean {
  return document.querySelector('.tools-over') !== null
}

// Whether no key is the score's, for something else has the keyboard.
export function isCovered(): boolean {
  return hasOpened() || isUnderTools()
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

function isWithin(box: Element | null, target: EventTarget | null): boolean {
  return target instanceof Node && box?.contains(target) === true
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

// Whether the press that is on the screen, or was last, does so.
let isOnlyClosing = false

// Whether the fingers on the screen do nothing but close what is open. A finger
// that comes down after the first one finds it closed.
export function areOnlyClosing(): boolean {
  return isOnlyClosing
}

// Makes a press outside what is open over the page close it, and do nothing
// else wherever it falls: what is pressed never hears of it. It is called
// once, before anything of the page listens.
export function closeOnPressOutside(): void {
  const keepFromPage = (event: MouseEvent) => {
    if (!isOnlyClosing) return
    event.preventDefault()
    event.stopPropagation()
  }
  window.addEventListener(
    'pointerdown',
    (event) => {
      noteScreen()
      isOnlyClosing =
        onlyCloses(event.target) || (!event.isPrimary && isOnlyClosing)
      keepFromPage(event)
      for (const { box, onLeave } of [...leaving]) {
        if (!isWithin(box.current, event.target)) onLeave()
      }
    },
    { capture: true },
  )
  window.addEventListener('keydown', noteScreen, { capture: true })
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
// outside `box`, when the focus goes to something else on the page, or when a
// popover opens, which may leave the focus where it is. An
// Escape, or the system's way back on Android, calls `onEscape` wherever the
// focus is, and goes no further.
// A blur that sends the focus nowhere is not leaving. Safari gives a
// pressed button no focus, so a tap on one of the box's own buttons looks
// like that, and so does putting a phone's keyboard away.
export function useLeaving(
  box: RefObject<HTMLElement | null>,
  isOpen: boolean,
  onLeave: () => void,
  onEscape: () => void,
): void {
  useSystemBack(isOpen, onEscape)
  useEffect(() => {
    if (!isOpen) return
    const left = { box, onLeave }
    const checkFocus = (event: FocusEvent) => {
      if (!isWithin(box.current, event.target)) onLeave()
    }
    const checkOpened = ({ target }: Event) => {
      const isOpened =
        target instanceof Element && target.matches(':popover-open')
      if (isOpened && !isWithin(box.current, target)) onLeave()
    }
    const checkKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      if (!hearsBack()) onEscape()
    }
    leaving.add(left)
    document.addEventListener('focusin', checkFocus)
    // A popover says that it opened to itself alone.
    document.addEventListener('toggle', checkOpened, true)
    document.addEventListener('keydown', checkKey)
    return () => {
      leaving.delete(left)
      document.removeEventListener('focusin', checkFocus)
      document.removeEventListener('toggle', checkOpened, true)
      document.removeEventListener('keydown', checkKey)
    }
  })
}
